//! Signed widget catalog v2: every widget of the creator portal, beside the
//! frozen catalog v1, which keeps listing the PlayerVox widgets for the
//! applications already released.
//!
//! The envelope has the v1 shape with `formatVersion` 2 and its own
//! domain-separation string, so no v1 or seed signature verifies as v2 and
//! no v2 envelope opens as v1. The payload holds four tables: `categories`
//! (the list widgets refer to), `publishers`, `widgets` (the listing of each
//! ID, editable without a new version) and `targets` (one package version
//! each, with its release notes).
//!
//! Forward compatibility: an unknown object key of the payload is ignored,
//! an unknown value of a known key is refused, and an entry whose `requires`
//! names a feature this reader does not support is skipped rather than
//! refusing the catalog. The envelope and the manifest stay strict.
//!
//! The reader passes the features it supports: pinning a schema that knows
//! a grammar announces nothing (ADR 0009). A target whose manifest needs a
//! feature its own `requires` does not name is a producer error, skipped
//! too, never a refusal of the catalog.

mod listing;

use std::collections::{BTreeMap, BTreeSet};

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Map, Value};

use crate::catalog::{
    self, BUILT_IN_TAG, CatalogError, Origin, PackageRef, TAGS, Target, TargetStatus,
    decode_canonical, decode_sha256, valid_key_id,
};
use crate::identifiers::{PLAYERVOX_HANDLE, handle_syntax, id_owner, validate_domain};
use crate::json::{has_exact_fields, parse_strict};
use crate::limits::{
    MAX_CATALOG_CATEGORIES, MAX_CATALOG_LIFETIME_DAYS, MAX_CATALOG_PUBLISHERS,
    MAX_CATALOG_URL_BYTES, MAX_CATALOG_V2_BYTES, MAX_CATALOG_V2_PAYLOAD_BYTES,
    MAX_CATALOG_V2_TARGETS, MAX_CATALOG_V2_WIDGETS, MAX_CATEGORY_ID_BYTES,
    MAX_CATEGORY_LABEL_CHARS, MAX_GAME_NAME_CHARS, MAX_GAME_SLUG_BYTES, MAX_HANDLE_BYTES,
    MAX_KEY_ID_BYTES, MAX_LISTING_DESCRIPTION_CHARS, MAX_LISTING_GAMES, MAX_PACKAGE_BYTES,
    MAX_PREVIEW_BYTES, MAX_PUBLISHER_DOMAINS, MAX_PUBLISHER_NAME_CHARS, MAX_RELEASE_NOTES_CHARS,
    MAX_SPDX_LICENSE_BYTES, MAX_SUPPORT_EMAIL_BYTES,
};
use crate::manifest::{
    Manifest, ManifestError, is_reserved_id, valid_widget_id, validate_manifest_value,
};
use crate::model::{Field, ValueType};
use crate::package::hex;

pub use listing::{
    INVISIBLE_CHARACTERS, PROPRIETARY_LICENSE, display_text, email, link, spdx_license,
};

/// Signed prefix of the catalog v2. It differs from the v1 catalog and seed
/// domains, so a signature never verifies across them.
pub const CATALOG_V2_DOMAIN: &[u8] = b"OverCrow widget catalog v2\0";

pub const FORMAT_VERSION: i64 = 2;

/// The catalog v2 lives beside v1; the applications that read v2 read only
/// v2.
pub const PRODUCTION_BASE_URL: &str = "https://overcrow.playervox.com/marketplace/widgets/v2/";
/// Local marketplace of a development host; production hosts refuse it.
pub const DEVELOPMENT_BASE_URL: &str = "http://127.0.0.1:8787/marketplace/widgets/v2/";
pub const CATALOG_FILE: &str = "catalog.json";

/// The category every catalog lists: widgets of a removed category move
/// there.
pub const CATEGORY_OTHER: &str = "other";

/// The categories PlayerVox starts with: `(id, English label, French
/// label)`. Readers take the list from each catalog, never from here.
pub const INITIAL_CATEGORIES: &[(&str, &str, &str)] = &[
    ("game-tools", "Game tools", "Outils de jeu"),
    ("performance", "Performance", "Performance"),
    ("communication", "Communication", "Communication"),
    ("productivity", "Productivity", "Productivité"),
    ("media", "Media", "Médias"),
    ("streaming", "Streaming", "Streaming"),
    (CATEGORY_OTHER, "Other", "Autre"),
];

pub use crate::accounts::{FEATURE_ACCOUNT_KEY, FEATURE_ACCOUNT_OAUTH};
pub use crate::integrated::{
    FEATURE_SERVICE_STEAM, FEATURE_SERVICE_TWITCH, FEATURE_STEAM_EVENTS,
    FEATURE_STEAM_LOCAL_ACHIEVEMENTS, FEATURE_TWITCH_EVENTS,
};

/// A network rule with a `file` parameter (`<name>.<extension>`):
/// a reader whose broker does not match it would refuse the manifest.
pub const FEATURE_NETWORK_FILE_PARAM: &str = "network-file-param";

/// The active game is not sensitive: `game.read`, or the PlayerVox score
/// beside a way out of the computer (`network`, `links`, `clipboardWrite`
/// or an account). A reader that holds the game sensitive would refuse the
/// manifest.
pub const FEATURE_ACTIVE_GAME: &str = "active-game";

pub use crate::game_events::{
    FEATURE_GAME_EVENTS_POE2, FEATURE_GAME_EVENTS_WARFRAME,
    FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS,
};
pub use crate::links::FEATURE_OPEN_LINKS;
pub use crate::on_demand::FEATURE_ON_DEMAND;
pub use crate::tokens::{FEATURE_USER_ACCENT, FEATURE_USER_ACCENT_ROLES};
pub use crate::wrapper::FEATURE_MENU_CLOSES;

/// Every feature name of `requires` this schema defines. A reader passes
/// the ones it implements to [`validate_catalog`]; a tool that only shows
/// entries (the website) may pass them all.
pub const KNOWN_FEATURES: &[&str] = &[
    FEATURE_ACCOUNT_KEY,
    FEATURE_ACCOUNT_OAUTH,
    FEATURE_SERVICE_STEAM,
    FEATURE_SERVICE_TWITCH,
    FEATURE_NETWORK_FILE_PARAM,
    FEATURE_MENU_CLOSES,
    FEATURE_TWITCH_EVENTS,
    FEATURE_OPEN_LINKS,
    FEATURE_STEAM_EVENTS,
    FEATURE_ACTIVE_GAME,
    FEATURE_STEAM_LOCAL_ACHIEVEMENTS,
    FEATURE_GAME_EVENTS_WARFRAME,
    FEATURE_GAME_EVENTS_POE2,
    FEATURE_USER_ACCENT,
    FEATURE_USER_ACCENT_ROLES,
    FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS,
    FEATURE_ON_DEMAND,
];

pub const ENVELOPE_FIELDS: &[Field] = &[
    Field::required(
        "formatVersion",
        ValueType::Integer { min: 2, max: 2 },
        "Envelope format.",
    ),
    Field::required(
        "keyId",
        ValueType::Text(&MAX_KEY_ID_BYTES),
        "Signing key ID, the family of the catalog v1: production IDs are `overcrow-widgets-YYYY-NN`.",
    ),
    Field::required(
        "payload",
        ValueType::Record("Base64url"),
        "Canonical unpadded Base64url of the payload bytes, at most `MAX_CATALOG_V2_PAYLOAD_BYTES` decoded.",
    ),
    Field::required(
        "signature",
        ValueType::Record("Base64url"),
        "Canonical unpadded Base64url of the 64-byte Ed25519 signature of the domain string followed by the payload bytes.",
    ),
];

pub const CATALOG_FIELDS: &[Field] = &[
    Field::required(
        "formatVersion",
        ValueType::Integer { min: 2, max: 2 },
        "Catalog format.",
    ),
    Field::required(
        "sequence",
        ValueType::Integer {
            min: 1,
            max: (1 << 53) - 1,
        },
        "Anti-rollback sequence of the catalog v2, started at 1 and independent of the v1 sequence.",
    ),
    Field::required(
        "generatedAt",
        ValueType::Record("UTC timestamp"),
        "`YYYY-MM-DDTHH:MM:SSZ`.",
    ),
    Field::required(
        "expiresAt",
        ValueType::Record("UTC timestamp"),
        "After `generatedAt`, at most `MAX_CATALOG_LIFETIME_DAYS` later in production.",
    ),
    Field::required(
        "categories",
        ValueType::ListOf("Category", &MAX_CATALOG_CATEGORIES),
        "Categories in display order, unique by ID, `other` included.",
    ),
    Field::required(
        "publishers",
        ValueType::ListOf("Publisher", &MAX_CATALOG_PUBLISHERS),
        "Publishers of the listed widgets, unique by handle.",
    ),
    Field::required(
        "widgets",
        ValueType::ListOf("Widget", &MAX_CATALOG_V2_WIDGETS),
        "One entry per listed widget ID.",
    ),
    Field::required(
        "targets",
        ValueType::ListOf("TargetV2", &MAX_CATALOG_V2_TARGETS),
        "Listed package versions, unique by ID and version.",
    ),
];

pub const CATEGORY_FIELDS: &[Field] = &[
    Field::required(
        "id",
        ValueType::Identifier(&MAX_CATEGORY_ID_BYTES),
        "`[a-z][a-z0-9-]*` without a final hyphen.",
    ),
    Field::required(
        "labels",
        ValueType::Record("LocalizedText"),
        "Label per locale, `en` required, each at most `MAX_CATEGORY_LABEL_CHARS` characters on one line.",
    ),
];

pub const PUBLISHER_FIELDS: &[Field] = &[
    Field::required(
        "handle",
        ValueType::Text(&MAX_HANDLE_BYTES),
        "Handle grammar (see Publisher handles and widget ID ownership); readers do not check the registration policy.",
    ),
    Field::required(
        "name",
        ValueType::Chars(&MAX_PUBLISHER_NAME_CHARS),
        "Displayed name, display text on one line.",
    ),
    Field::optional(
        "domains",
        ValueType::ListOf("domain", &MAX_PUBLISHER_DOMAINS),
        "Distinct domains under which the publisher owns widget IDs, each verified at least once. No two publishers list equal or nested domains; `playervox.com` and its subdomains belong to `playervox` only.",
    ),
    Field::optional(
        "verifiedDomain",
        ValueType::Record("domain"),
        "The domain verified now, one of `domains`, shown with the verified-domain badge.",
    ),
];

pub const WIDGET_FIELDS: &[Field] = &[
    Field::required(
        "id",
        ValueType::Record("widget ID"),
        "Widget ID of the manifest grammar, owned by the publisher (see Publisher handles and widget ID ownership); unique.",
    ),
    Field::required(
        "publisher",
        ValueType::Text(&MAX_HANDLE_BYTES),
        "Handle of an entry of `publishers`.",
    ),
    Field::optional(
        "tags",
        ValueType::Record("list of tags"),
        "Distinct tags of the catalog v1 set; `built-in` only for the publisher `playervox` on a `com.playervox.*` ID. They apply to every version.",
    ),
    Field::required(
        "listing",
        ValueType::Record("ListingV2"),
        "Store text and links.",
    ),
    Field::optional(
        "preview",
        ValueType::Record("PreviewV2"),
        "One PNG preview for every version.",
    ),
    Field::optional(
        "requires",
        ValueType::Record("list of feature names"),
        "Features a reader must support to use the entry. Unless it is a list of features the reader supports, the reader skips the widget and its targets.",
    ),
    Field::optional(
        "firstPublishedAt",
        ValueType::Record("UTC timestamp"),
        "When the ID first entered a catalog, never after `generatedAt`; it never changes once signed. Display information: readers show the widget as new for a while.",
    ),
];

pub const LISTING_FIELDS: &[Field] = &[
    Field::required(
        "defaultLocale",
        ValueType::Keyword(&["en"]),
        "Always `en`: the text shown when the player's locale has none.",
    ),
    Field::required(
        "description",
        ValueType::Record("LocalizedText"),
        "Description per locale, `en` required, at most `MAX_LISTING_LOCALIZATIONS` locales, each at most `MAX_LISTING_DESCRIPTION_CHARS` characters; line feeds allowed.",
    ),
    Field::required(
        "category",
        ValueType::Identifier(&MAX_CATEGORY_ID_BYTES),
        "ID of an entry of `categories`.",
    ),
    Field::optional(
        "games",
        ValueType::ListOf("Game", &MAX_LISTING_GAMES),
        "PlayerVox games the widget is made for, distinct by ID.",
    ),
    Field::required(
        "spdxLicense",
        ValueType::Text(&MAX_SPDX_LICENSE_BYTES),
        "A simple SPDX license expression, by grammar only, or exactly `LicenseRef-Proprietary`.",
    ),
    Field::required(
        "support",
        ValueType::Record("Support"),
        "How players reach the publisher.",
    ),
    Field::optional(
        "privacyPolicyUrl",
        ValueType::Text(&MAX_CATALOG_URL_BYTES),
        "Link; required when a listed, not skipped version declares `permissions.network`.",
    ),
    Field::optional(
        "sourceUrl",
        ValueType::Text(&MAX_CATALOG_URL_BYTES),
        "Link to a public source repository; shown as a public-source badge.",
    ),
];

pub const GAME_FIELDS: &[Field] = &[
    Field::required(
        "id",
        ValueType::Id,
        "ID of the game in the PlayerVox games database; the key of the game filter.",
    ),
    Field::required(
        "slug",
        ValueType::Text(&MAX_GAME_SLUG_BYTES),
        "`[a-z0-9-]` starting and ending with a letter or digit: the page `https://playervox.com/games/<slug>`.",
    ),
    Field::required(
        "name",
        ValueType::Chars(&MAX_GAME_NAME_CHARS),
        "Game name, display text on one line.",
    ),
];

pub const SUPPORT_FIELDS: &[Field] = &[
    Field::optional(
        "url",
        ValueType::Text(&MAX_CATALOG_URL_BYTES),
        "Support page, a link.",
    ),
    Field::optional(
        "email",
        ValueType::Text(&MAX_SUPPORT_EMAIL_BYTES),
        "Public support address. Exactly one of `url` and `email` is present.",
    ),
];

pub const PREVIEW_FIELDS: &[Field] = &[
    Field::required(
        "url",
        ValueType::Text(&MAX_CATALOG_URL_BYTES),
        "Exactly `<base>previews/<id>/<sha256>.png`.",
    ),
    Field::required(
        "mediaType",
        ValueType::Keyword(&["image/png"]),
        "Media type.",
    ),
    Field::required(
        "size",
        ValueType::Integer {
            min: 1,
            max: MAX_PREVIEW_BYTES.value as i64,
        },
        "Image bytes.",
    ),
    Field::required(
        "sha256",
        ValueType::Record("lowercase hex SHA-256"),
        "Image digest.",
    ),
];

pub const TARGET_FIELDS: &[Field] = &[
    Field::required(
        "manifest",
        ValueType::Record("manifest"),
        "The package's manifest object, validated strictly as v1; its ID names an entry of `widgets`.",
    ),
    Field::required(
        "status",
        ValueType::Keyword(crate::catalog::STATUSES),
        "As in the catalog v1.",
    ),
    Field::required(
        "package",
        ValueType::Record("PackageRef"),
        "As in the catalog v1, with `url` exactly `<base>packages/<id>/<version>/<sha256>.ocpkg` under the v2 base.",
    ),
    Field::optional(
        "releaseNotes",
        ValueType::Record("LocalizedText"),
        "Release notes of this version per locale, `en` required, at most `MAX_LISTING_LOCALIZATIONS` locales, each at most `MAX_RELEASE_NOTES_CHARS` characters; line feeds allowed.",
    ),
    Field::optional(
        "requires",
        ValueType::Record("list of feature names"),
        "Features a reader must support to use the entry, naming every feature its manifest needs (`account-key`, `account-oauth`). Unless it is a list of features the reader supports that covers the manifest's, the reader skips the target.",
    ),
];

/// Package references keep the v1 fields; listed here for the reference.
pub const PACKAGE_REF_FIELDS: &[Field] = &[
    Field::required(
        "url",
        ValueType::Text(&MAX_CATALOG_URL_BYTES),
        "Exactly `<base>packages/<id>/<version>/<sha256>.ocpkg`.",
    ),
    Field::required(
        "size",
        ValueType::Integer {
            min: 1,
            max: MAX_PACKAGE_BYTES.value as i64,
        },
        "Archive bytes.",
    ),
    Field::required(
        "sha256",
        ValueType::Record("lowercase hex SHA-256"),
        "Archive digest.",
    ),
];

/// Fixed reasons a catalog v2 is refused. [`CatalogV2Error::as_str`] is the
/// prefix of the shared invalid vectors.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CatalogV2Error {
    EnvelopeSize,
    Envelope,
    FormatVersion,
    KeyId,
    PayloadSize,
    Payload,
    Signature,
    Sequence,
    Time,
    NotYetValid,
    Expired,
    /// More categories, publishers, widgets or targets than allowed.
    Limit,
    Category,
    Publisher,
    /// A publisher domain: grammar, overlap with another publisher, or
    /// `playervox.com` for another publisher.
    Domain,
    PublisherRef,
    Widget,
    DuplicateWidget,
    Ownership,
    Tag,
    BuiltInId,
    Listing,
    DefaultLocale,
    Description,
    CategoryRef,
    Games,
    License,
    Support,
    PrivacyPolicy,
    SourceUrl,
    Preview,
    Manifest(ManifestError),
    Status,
    PackageRef,
    Url,
    ReleaseNotes,
    DuplicateTarget,
    UnknownWidget,
    /// A widget's `firstPublishedAt`: not a UTC timestamp, or after the
    /// catalog's `generatedAt`.
    FirstPublished,
}

impl CatalogV2Error {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::EnvelopeSize => "envelope_size",
            Self::Envelope => "envelope",
            Self::FormatVersion => "format_version",
            Self::KeyId => "key_id",
            Self::PayloadSize => "payload_size",
            Self::Payload => "payload",
            Self::Signature => "signature",
            Self::Sequence => "sequence",
            Self::Time => "time",
            Self::NotYetValid => "not_yet_valid",
            Self::Expired => "expired",
            Self::Limit => "limit",
            Self::Category => "category",
            Self::Publisher => "publisher",
            Self::Domain => "domain",
            Self::PublisherRef => "publisher_ref",
            Self::Widget => "widget",
            Self::DuplicateWidget => "duplicate_widget",
            Self::Ownership => "ownership",
            Self::Tag => "tag",
            Self::BuiltInId => "built_in_id",
            Self::Listing => "listing",
            Self::DefaultLocale => "default_locale",
            Self::Description => "description",
            Self::CategoryRef => "category_ref",
            Self::Games => "games",
            Self::License => "license",
            Self::Support => "support",
            Self::PrivacyPolicy => "privacy_policy",
            Self::SourceUrl => "source_url",
            Self::Preview => "preview",
            Self::Manifest(_) => "manifest",
            Self::Status => "status",
            Self::PackageRef => "package_ref",
            Self::Url => "url",
            Self::ReleaseNotes => "release_notes",
            Self::DuplicateTarget => "duplicate_target",
            Self::UnknownWidget => "unknown_widget",
            Self::FirstPublished => "first_published",
        }
    }
}

/// Text per locale (`xx` or `xx-YY`), `en` always present.
pub type LocalizedText = BTreeMap<String, String>;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Category {
    pub id: String,
    pub labels: LocalizedText,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Publisher {
    pub handle: String,
    pub name: String,
    pub domains: Vec<String>,
    pub verified_domain: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Game {
    pub id: u64,
    pub slug: String,
    pub name: String,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Support {
    Url(String),
    Email(String),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Listing {
    pub description: LocalizedText,
    pub category: String,
    pub games: Vec<Game>,
    pub spdx_license: String,
    pub support: Support,
    pub privacy_policy_url: Option<String>,
    pub source_url: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Widget {
    pub id: String,
    pub publisher: String,
    pub built_in: bool,
    pub listing: Listing,
    /// One PNG preview for every version (`image/png`).
    pub preview: Option<PackageRef>,
    /// When the ID first entered a catalog (Unix seconds), if the producer
    /// says so.
    pub first_published_at: Option<i64>,
}

/// A listed version: the v1 target (its `built_in` and `preview` copied from
/// its widget entry) and its release notes, empty when absent.
#[derive(Clone, Debug, PartialEq)]
pub struct TargetV2 {
    pub target: Target,
    pub release_notes: LocalizedText,
}

/// A verified catalog v2, without its skipped entries.
#[derive(Clone, Debug, PartialEq)]
pub struct CatalogV2 {
    pub sequence: u64,
    pub generated_at: i64,
    pub expires_at: i64,
    pub categories: Vec<Category>,
    pub publishers: Vec<Publisher>,
    pub widgets: Vec<Widget>,
    pub targets: Vec<TargetV2>,
}

/// A parsed envelope whose signature is not verified yet.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Envelope {
    pub key_id: String,
    pub payload: Vec<u8>,
    pub signature: [u8; 64],
}

impl Envelope {
    /// The exact bytes the Ed25519 signature covers.
    pub fn signed_message(&self) -> Vec<u8> {
        [CATALOG_V2_DOMAIN, &self.payload].concat()
    }
}

/// Parses a catalog v2 envelope. It does not verify the signature.
pub fn open_envelope(bytes: &[u8]) -> Result<Envelope, CatalogV2Error> {
    use CatalogV2Error as E;
    if bytes.len() as u64 > MAX_CATALOG_V2_BYTES.value {
        return Err(E::EnvelopeSize);
    }
    let value = parse_strict(bytes, MAX_CATALOG_V2_BYTES.value).ok_or(E::Envelope)?;
    let object = value.as_object().ok_or(E::Envelope)?;
    if object.get("formatVersion").and_then(Value::as_i64) != Some(FORMAT_VERSION) {
        return Err(E::FormatVersion);
    }
    if !has_exact_fields(object, &[ENVELOPE_FIELDS]) {
        return Err(E::Envelope);
    }
    let key_id = object["keyId"].as_str().ok_or(E::Envelope)?;
    if !valid_key_id(key_id) {
        return Err(E::KeyId);
    }
    let payload = object["payload"].as_str().ok_or(E::Envelope)?;
    if payload.len() > (MAX_CATALOG_V2_PAYLOAD_BYTES.value as usize).div_ceil(3) * 4 {
        return Err(E::PayloadSize);
    }
    let payload = decode_canonical(payload).ok_or(E::Envelope)?;
    if payload.len() as u64 > MAX_CATALOG_V2_PAYLOAD_BYTES.value {
        return Err(E::PayloadSize);
    }
    let signature = object["signature"]
        .as_str()
        .filter(|text| text.len() <= 88)
        .and_then(decode_canonical)
        .and_then(|bytes| <[u8; 64]>::try_from(bytes).ok())
        .ok_or(E::Signature)?;
    Ok(Envelope {
        key_id: key_id.to_owned(),
        payload,
        signature,
    })
}

/// Encodes an envelope; used by the signing pipeline and the vectors.
pub fn encode_envelope(key_id: &str, payload: &[u8], signature: &[u8; 64]) -> Vec<u8> {
    format!(
        "{{\"formatVersion\":{FORMAT_VERSION},\"keyId\":\"{key_id}\",\"payload\":\"{}\",\"signature\":\"{}\"}}",
        URL_SAFE_NO_PAD.encode(payload),
        URL_SAFE_NO_PAD.encode(signature)
    )
    .into_bytes()
}

/// The base URL of the catalog v2 of `origin`.
pub const fn base_url(origin: Origin) -> &'static str {
    match origin {
        Origin::Production => PRODUCTION_BASE_URL,
        Origin::Development => DEVELOPMENT_BASE_URL,
    }
}

/// Validates a verified catalog v2 payload at `now` (Unix seconds) for a
/// reader that supports the features `supported`. Skipped entries and
/// widgets left without a target are not returned.
pub fn validate_catalog(
    payload: &[u8],
    now: i64,
    origin: Origin,
    supported: &[&str],
) -> Result<CatalogV2, CatalogV2Error> {
    use CatalogV2Error as E;
    if payload.len() as u64 > MAX_CATALOG_V2_PAYLOAD_BYTES.value {
        return Err(E::PayloadSize);
    }
    let value = parse_strict(payload, MAX_CATALOG_V2_PAYLOAD_BYTES.value).ok_or(E::Payload)?;
    let Value::Object(object) = value else {
        return Err(E::Payload);
    };
    if object.get("formatVersion").and_then(Value::as_i64) != Some(FORMAT_VERSION) {
        return Err(E::FormatVersion);
    }
    if !has_required(&object, CATALOG_FIELDS) {
        return Err(E::Payload);
    }
    let sequence = catalog::sequence(&object["sequence"]).map_err(|_| E::Sequence)?;
    let lifetime = (origin == Origin::Production).then_some(MAX_CATALOG_LIFETIME_DAYS.value);
    let (generated_at, expires_at) =
        catalog::validity(&object, now, lifetime).map_err(|error| match error {
            CatalogError::NotYetValid => E::NotYetValid,
            CatalogError::Expired => E::Expired,
            _ => E::Time,
        })?;
    let categories = categories(&object["categories"])?;
    let publishers = publishers(&object["publishers"])?;
    let (mut widgets, skipped) = widgets(
        &object["widgets"],
        &categories,
        &publishers,
        origin,
        supported,
        generated_at,
    )?;
    let targets = targets(&object["targets"], &widgets, &skipped, origin, supported)?;

    // A widget without a retained version (all skipped, or none listed) is
    // not shown.
    let mut kept = Vec::with_capacity(widgets.len());
    for widget in widgets.drain(..) {
        let versions: Vec<&TargetV2> = targets
            .iter()
            .filter(|target| target.target.manifest.id == widget.id)
            .collect();
        if versions.is_empty() {
            continue;
        }
        let network = versions
            .iter()
            .any(|target| !target.target.manifest.permissions.network.is_empty());
        if network && widget.listing.privacy_policy_url.is_none() {
            return Err(E::PrivacyPolicy);
        }
        kept.push(widget);
    }
    Ok(CatalogV2 {
        sequence,
        generated_at,
        expires_at,
        categories,
        publishers,
        widgets: kept,
        targets,
    })
}

/// Every required field is present; other keys are ignored (forward
/// compatibility). Known fields are validated by the caller.
fn has_required(object: &Map<String, Value>, fields: &[Field]) -> bool {
    fields
        .iter()
        .all(|field| !field.required || object.contains_key(field.name))
}

/// `[a-z][a-z0-9-]*` without a final hyphen, at most `maximum` bytes: a
/// category ID or a feature name.
fn identifier(text: &str, maximum: u64) -> bool {
    text.len() as u64 <= maximum
        && text.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && !text.ends_with('-')
        && text
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

fn list(value: &Value, maximum: u64, invalid: CatalogV2Error) -> Result<&[Value], CatalogV2Error> {
    let list = value.as_array().ok_or(invalid)?;
    if list.len() as u64 > maximum {
        return Err(CatalogV2Error::Limit);
    }
    Ok(list)
}

fn categories(value: &Value) -> Result<Vec<Category>, CatalogV2Error> {
    let invalid = CatalogV2Error::Category;
    let mut categories: Vec<Category> = Vec::new();
    for entry in list(value, MAX_CATALOG_CATEGORIES.value, invalid)? {
        let entry = entry.as_object().ok_or(invalid)?;
        if !has_required(entry, CATEGORY_FIELDS) {
            return Err(invalid);
        }
        let id = entry["id"]
            .as_str()
            .filter(|id| identifier(id, MAX_CATEGORY_ID_BYTES.value))
            .ok_or(invalid)?;
        let labels = listing::localized(&entry["labels"], MAX_CATEGORY_LABEL_CHARS.value, false)
            .ok_or(invalid)?;
        if categories.iter().any(|category| category.id == id) {
            return Err(invalid);
        }
        categories.push(Category {
            id: id.to_owned(),
            labels,
        });
    }
    if !categories
        .iter()
        .any(|category| category.id == CATEGORY_OTHER)
    {
        return Err(invalid);
    }
    Ok(categories)
}

fn publishers(value: &Value) -> Result<Vec<Publisher>, CatalogV2Error> {
    use CatalogV2Error as E;
    let mut publishers: Vec<Publisher> = Vec::new();
    // Every domain of the catalog and the index of its publisher.
    let mut owners: BTreeMap<String, usize> = BTreeMap::new();
    for entry in list(value, MAX_CATALOG_PUBLISHERS.value, E::Publisher)? {
        let entry = entry.as_object().ok_or(E::Publisher)?;
        if !has_required(entry, PUBLISHER_FIELDS) {
            return Err(E::Publisher);
        }
        let handle = entry["handle"]
            .as_str()
            .filter(|handle| handle_syntax(handle).is_ok())
            .ok_or(E::Publisher)?;
        let name = entry["name"]
            .as_str()
            .filter(|name| display_text(name, MAX_PUBLISHER_NAME_CHARS.value, false))
            .ok_or(E::Publisher)?;
        if publishers
            .iter()
            .any(|publisher| publisher.handle == handle)
        {
            return Err(E::Publisher);
        }
        let mut domains: Vec<String> = Vec::new();
        if let Some(list_value) = entry.get("domains") {
            for domain in
                list(list_value, MAX_PUBLISHER_DOMAINS.value, E::Domain).map_err(|_| E::Domain)?
            {
                let domain = domain
                    .as_str()
                    .filter(|domain| validate_domain(domain, handle).is_ok())
                    .ok_or(E::Domain)?;
                if owners.insert(domain.to_owned(), publishers.len()).is_some() {
                    return Err(E::Domain);
                }
                domains.push(domain.to_owned());
            }
        }
        let verified_domain = match entry.get("verifiedDomain") {
            None => None,
            Some(domain) => Some(
                domain
                    .as_str()
                    .filter(|domain| domains.iter().any(|owned| owned == domain))
                    .ok_or(E::Publisher)?
                    .to_owned(),
            ),
        };
        publishers.push(Publisher {
            handle: handle.to_owned(),
            name: name.to_owned(),
            domains,
            verified_domain,
        });
    }
    // No domain of a publisher is equal to or nested in another publisher's.
    for (domain, owner) in &owners {
        let mut rest = domain.as_str();
        while let Some((_, parent)) = rest.split_once('.') {
            if parent.contains('.') && owners.get(parent).is_some_and(|other| other != owner) {
                return Err(E::Domain);
            }
            rest = parent;
        }
    }
    Ok(publishers)
}

/// Whether this reader may use an entry: `requires` absent, or a list of
/// features it supports (an empty list included). Anything else, a
/// malformed `requires` included, skips the entry: a requirement the reader
/// cannot read is one it cannot honour, and skipping never refuses the
/// catalog.
fn supported(entry: &Map<String, Value>, features: &[&str]) -> bool {
    match entry.get("requires") {
        None => true,
        Some(Value::Array(names)) => names
            .iter()
            .all(|name| name.as_str().is_some_and(|name| features.contains(&name))),
        Some(_) => false,
    }
}

/// Whether the target's own `requires` names every feature its manifest
/// needs. It is read only once [`supported`] accepted the entry.
fn requires_cover(entry: &Map<String, Value>, manifest: &Manifest) -> bool {
    let named: BTreeSet<&str> = entry
        .get("requires")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    manifest
        .features()
        .iter()
        .all(|feature| named.contains(feature))
}

fn widgets(
    value: &Value,
    categories: &[Category],
    publishers: &[Publisher],
    origin: Origin,
    features: &[&str],
    generated_at: i64,
) -> Result<(Vec<Widget>, BTreeSet<String>), CatalogV2Error> {
    use CatalogV2Error as E;
    let mut widgets: Vec<Widget> = Vec::new();
    let mut skipped = BTreeSet::new();
    let mut ids = BTreeSet::new();
    for entry in list(value, MAX_CATALOG_V2_WIDGETS.value, E::Widget)? {
        let entry = entry.as_object().ok_or(E::Widget)?;
        let id = entry
            .get("id")
            .and_then(Value::as_str)
            .filter(|id| valid_widget_id(id))
            .ok_or(E::Widget)?;
        if !ids.insert(id.to_owned()) {
            return Err(E::DuplicateWidget);
        }
        if !supported(entry, features) {
            // Only the ID and `requires` of a skipped entry are read.
            skipped.insert(id.to_owned());
            continue;
        }
        if !has_required(entry, WIDGET_FIELDS) {
            return Err(E::Widget);
        }
        let publisher = entry["publisher"]
            .as_str()
            .and_then(|handle| {
                publishers
                    .iter()
                    .find(|publisher| publisher.handle == handle)
            })
            .ok_or(E::PublisherRef)?;
        id_owner(id, &publisher.handle, &publisher.domains).map_err(|_| E::Ownership)?;
        let built_in = match entry.get("tags") {
            None => false,
            Some(tags) => {
                let tags = tags.as_array().ok_or(E::Tag)?;
                let mut unique = BTreeSet::new();
                for tag in tags {
                    let tag = tag.as_str().ok_or(E::Tag)?;
                    if !TAGS.iter().any(|known| known.name == tag) || !unique.insert(tag) {
                        return Err(E::Tag);
                    }
                }
                unique.contains(BUILT_IN_TAG)
            }
        };
        if built_in && (publisher.handle != PLAYERVOX_HANDLE || !is_reserved_id(id)) {
            return Err(E::BuiltInId);
        }
        let listing = validate_listing(&entry["listing"], categories)?;
        let preview = entry
            .get("preview")
            .map(|preview| validate_preview(preview, origin, id))
            .transpose()?;
        let first_published_at = entry
            .get("firstPublishedAt")
            .map(|time| {
                time.as_str()
                    .and_then(catalog::parse_timestamp)
                    .filter(|time| *time <= generated_at)
                    .ok_or(E::FirstPublished)
            })
            .transpose()?;
        widgets.push(Widget {
            id: id.to_owned(),
            publisher: publisher.handle.clone(),
            built_in,
            listing,
            preview,
            first_published_at,
        });
    }
    Ok((widgets, skipped))
}

/// Validates a widget entry's `listing` against the catalog's categories.
/// The creator portal checks a submitted listing with it.
pub fn validate_listing(value: &Value, categories: &[Category]) -> Result<Listing, CatalogV2Error> {
    use CatalogV2Error as E;
    let object = value.as_object().ok_or(E::Listing)?;
    if !has_required(object, LISTING_FIELDS) {
        return Err(match () {
            () if !object.contains_key("support") => E::Support,
            () => E::Listing,
        });
    }
    if object["defaultLocale"] != "en" {
        return Err(E::DefaultLocale);
    }
    let description = listing::localized(
        &object["description"],
        MAX_LISTING_DESCRIPTION_CHARS.value,
        true,
    )
    .ok_or(E::Description)?;
    let category = object["category"]
        .as_str()
        .filter(|id| categories.iter().any(|category| category.id == *id))
        .ok_or(E::CategoryRef)?;
    let games = match object.get("games") {
        None => Vec::new(),
        Some(games) => listing::games(games).ok_or(E::Games)?,
    };
    let spdx_license = object["spdxLicense"]
        .as_str()
        .filter(|license| spdx_license(license))
        .ok_or(E::License)?;
    let support = object["support"].as_object().ok_or(E::Support)?;
    let support = match (support.get("url"), support.get("email")) {
        (Some(url), None) => Support::Url(
            url.as_str()
                .filter(|url| link(url))
                .ok_or(E::Support)?
                .to_owned(),
        ),
        (None, Some(address)) => Support::Email(
            address
                .as_str()
                .filter(|address| email(address))
                .ok_or(E::Support)?
                .to_owned(),
        ),
        _ => return Err(E::Support),
    };
    let optional_link = |name: &str, invalid: CatalogV2Error| match object.get(name) {
        None => Ok(None),
        Some(url) => url
            .as_str()
            .filter(|url| link(url))
            .map(|url| Some(url.to_owned()))
            .ok_or(invalid),
    };
    Ok(Listing {
        description,
        category: category.to_owned(),
        games,
        spdx_license: spdx_license.to_owned(),
        support,
        privacy_policy_url: optional_link("privacyPolicyUrl", E::PrivacyPolicy)?,
        source_url: optional_link("sourceUrl", E::SourceUrl)?,
    })
}

fn validate_preview(value: &Value, origin: Origin, id: &str) -> Result<PackageRef, CatalogV2Error> {
    let invalid = CatalogV2Error::Preview;
    let object = value.as_object().ok_or(invalid)?;
    if !has_required(object, PREVIEW_FIELDS) || object["mediaType"] != "image/png" {
        return Err(invalid);
    }
    let size = object["size"]
        .as_u64()
        .filter(|size| (1..=MAX_PREVIEW_BYTES.value).contains(size))
        .ok_or(invalid)?;
    let sha256 = object["sha256"]
        .as_str()
        .and_then(decode_sha256)
        .ok_or(invalid)?;
    let url = format!("{}previews/{id}/{}.png", base_url(origin), hex(&sha256));
    if object["url"].as_str() != Some(url.as_str()) {
        return Err(invalid);
    }
    Ok(PackageRef { url, size, sha256 })
}

fn targets(
    value: &Value,
    widgets: &[Widget],
    skipped_widgets: &BTreeSet<String>,
    origin: Origin,
    features: &[&str],
) -> Result<Vec<TargetV2>, CatalogV2Error> {
    use CatalogV2Error as E;
    let mut kept = Vec::new();
    let mut identities = BTreeSet::new();
    for entry in list(value, MAX_CATALOG_V2_TARGETS.value, E::Payload)? {
        let entry = entry.as_object().ok_or(E::Payload)?;
        if !supported(entry, features) {
            continue;
        }
        // The versions of a skipped widget are skipped unread: they may use
        // what this reader does not know, a newer manifest included.
        let widget_id = entry
            .get("manifest")
            .and_then(|manifest| manifest.get("id"))
            .and_then(Value::as_str);
        if widget_id.is_some_and(|id| skipped_widgets.contains(id)) {
            continue;
        }
        if !has_required(entry, TARGET_FIELDS) {
            return Err(E::Payload);
        }
        let manifest = validate_manifest_value(entry["manifest"].clone()).map_err(E::Manifest)?;
        if !requires_cover(entry, &manifest) {
            // A producer error: an older reader that knows the grammar but
            // not the feature would otherwise install the version.
            continue;
        }
        let widget = widgets
            .iter()
            .find(|widget| widget.id == manifest.id)
            .ok_or(E::UnknownWidget)?;
        let status = match entry["status"].as_str() {
            Some("verified") => TargetStatus::Verified,
            Some("security-suspended") => TargetStatus::SecuritySuspended,
            Some("revoked") => TargetStatus::Revoked,
            _ => return Err(E::Status),
        };
        let package = entry["package"].as_object().ok_or(E::PackageRef)?;
        if !has_required(package, PACKAGE_REF_FIELDS) {
            return Err(E::PackageRef);
        }
        let size = package["size"]
            .as_u64()
            .filter(|size| (1..=MAX_PACKAGE_BYTES.value).contains(size))
            .ok_or(E::PackageRef)?;
        let sha256 = package["sha256"]
            .as_str()
            .and_then(decode_sha256)
            .ok_or(E::PackageRef)?;
        let version = manifest.version.to_string();
        let url = format!(
            "{}packages/{}/{version}/{}.ocpkg",
            base_url(origin),
            manifest.id,
            hex(&sha256)
        );
        if package["url"].as_str() != Some(url.as_str()) {
            return Err(E::Url);
        }
        let release_notes = match entry.get("releaseNotes") {
            None => LocalizedText::new(),
            Some(notes) => listing::localized(notes, MAX_RELEASE_NOTES_CHARS.value, true)
                .ok_or(E::ReleaseNotes)?,
        };
        if !identities.insert((manifest.id.clone(), version)) {
            return Err(E::DuplicateTarget);
        }
        kept.push(TargetV2 {
            target: Target {
                built_in: widget.built_in,
                status,
                package: PackageRef { url, size, sha256 },
                preview: widget.preview.clone(),
                manifest,
            },
            release_notes,
        });
    }
    Ok(kept)
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;
    use crate::catalog::{TargetStatus, parse_timestamp};

    const BASE: &str = PRODUCTION_BASE_URL;

    fn now() -> i64 {
        parse_timestamp("2026-11-10T00:00:00Z").expect("timestamp")
    }

    fn digest(seed: u8) -> String {
        format!("{seed:02x}").repeat(32)
    }

    fn manifest(id: &str, version: &str, network: bool) -> Value {
        let mut manifest = json!({
            "schemaVersion": 1, "apiVersion": 1, "id": id, "version": version,
            "name": {"en": "Widget", "fr": "Widget"},
            "sizing": {
                "fit": "both",
                "preferred": {"width": 200, "height": 100},
                "min": {"width": 100, "height": 50},
                "max": {"width": 400, "height": 200}
            }
        });
        if network {
            manifest["permissions"] = json!({
                "network": [{"origin": "https://api.raidforge.gg", "method": "GET", "path": "/v1/status"}]
            });
        }
        manifest
    }

    fn target(id: &str, version: &str, seed: u8, network: bool) -> Value {
        let digest = digest(seed);
        json!({
            "manifest": manifest(id, version, network),
            "status": "verified",
            "package": {
                "url": format!("{BASE}packages/{id}/{version}/{digest}.ocpkg"),
                "size": 4096,
                "sha256": digest
            }
        })
    }

    fn categories() -> Value {
        Value::Array(
            INITIAL_CATEGORIES
                .iter()
                .map(|(id, en, fr)| json!({"id": id, "labels": {"en": en, "fr": fr}}))
                .collect(),
        )
    }

    fn valid() -> Value {
        let preview = digest(0xc1);
        let mut timers_new = target("gg.raidforge.timers", "1.2.0", 0xa2, true);
        timers_new["releaseNotes"] = json!({
            "en": "Alerts when a server goes down.\nFixes the Baron timer.",
            "fr": "Alerte en cas d’incident.\nCorrige le minuteur du Baron."
        });
        let mut timers_old = target("gg.raidforge.timers", "1.1.0", 0xa1, true);
        timers_old["status"] = json!("revoked");
        json!({
            "formatVersion": 2,
            "sequence": 1,
            "generatedAt": "2026-11-02T10:00:00Z",
            "expiresAt": "2027-01-31T10:00:00Z",
            "categories": categories(),
            "publishers": [
                {"handle": "playervox", "name": "PlayerVox", "domains": ["playervox.com"], "verifiedDomain": "playervox.com"},
                {"handle": "raidforge", "name": "Raidforge", "domains": ["raidforge.gg"], "verifiedDomain": "raidforge.gg"},
                {"handle": "nightowl", "name": "Night Owl Studio"}
            ],
            "widgets": [
                {
                    "id": "com.playervox.overcrow.clock",
                    "publisher": "playervox",
                    "tags": ["built-in"],
                    "listing": {
                        "defaultLocale": "en",
                        "description": {"en": "Shows the local time.", "fr": "Affiche l’heure locale."},
                        "category": "productivity",
                        "spdxLicense": "MIT",
                        "support": {"url": "https://github.com/Valhallab/playervox-overcrow-releases/issues"},
                        "sourceUrl": "https://github.com/Valhallab/playervox-overcrow-releases/tree/main/widgets/clock"
                    },
                    "preview": {
                        "url": format!("{BASE}previews/com.playervox.overcrow.clock/{preview}.png"),
                        "mediaType": "image/png",
                        "size": 40000,
                        "sha256": preview
                    }
                },
                {
                    "id": "gg.raidforge.timers",
                    "publisher": "raidforge",
                    "listing": {
                        "defaultLocale": "en",
                        "description": {"en": "Raid timers.\nServer alerts.", "fr": "Minuteurs de raid.", "de": "Raid-Timer."},
                        "category": "game-tools",
                        "games": [{"id": 1942, "slug": "the-witcher-3-wild-hunt", "name": "The Witcher 3: Wild Hunt"}],
                        "spdxLicense": "LicenseRef-Proprietary",
                        "support": {"email": "support@raidforge.gg"},
                        "privacyPolicyUrl": "https://raidforge.gg/privacy"
                    }
                },
                {
                    "id": "nightowl.focus",
                    "publisher": "nightowl",
                    "listing": {
                        "defaultLocale": "en",
                        "description": {"en": "A quiet focus timer."},
                        "category": "other",
                        "spdxLicense": "MIT OR Apache-2.0",
                        "support": {"url": "https://nightowl.example/support/"},
                        "sourceUrl": "https://codeberg.org/nightowl/focus"
                    }
                }
            ],
            "targets": [
                target("com.playervox.overcrow.clock", "1.0.0", 0xb1, false),
                timers_old,
                timers_new,
                target("nightowl.focus", "0.3.0", 0xd1, false)
            ]
        })
    }

    fn check(payload: &Value) -> Result<CatalogV2, CatalogV2Error> {
        check_with(payload, &[])
    }

    fn check_with(payload: &Value, supported: &[&str]) -> Result<CatalogV2, CatalogV2Error> {
        validate_catalog(
            &serde_json::to_vec(payload).expect("payload"),
            now(),
            Origin::Production,
            supported,
        )
    }

    fn refused(expected: CatalogV2Error, change: impl FnOnce(&mut Value)) {
        let mut payload = valid();
        change(&mut payload);
        assert_eq!(check(&payload).map(|_| ()), Err(expected), "{payload}");
    }

    /// Index of the timers widget and of its newest target.
    const TIMERS: usize = 1;
    const TIMERS_NEW: usize = 2;

    #[test]
    fn a_full_catalog_is_valid() {
        let catalog = check(&valid()).expect("valid catalog");
        assert_eq!(catalog.sequence, 1);
        assert_eq!(catalog.categories.len(), 7);
        assert_eq!(catalog.categories[0].labels["fr"], "Outils de jeu");
        assert_eq!(
            catalog.publishers[1].verified_domain.as_deref(),
            Some("raidforge.gg")
        );
        assert_eq!(catalog.widgets.len(), 3);
        let clock = &catalog.widgets[0];
        assert!(clock.built_in);
        assert!(clock.preview.is_some());
        let timers = &catalog.widgets[TIMERS];
        assert_eq!(
            timers.listing.support,
            Support::Email("support@raidforge.gg".into())
        );
        assert_eq!(timers.listing.games[0].slug, "the-witcher-3-wild-hunt");
        assert_eq!(timers.listing.description.len(), 3);
        assert_eq!(catalog.targets.len(), 4);
        assert!(catalog.targets[0].target.built_in);
        assert_eq!(catalog.targets[0].target.preview, clock.preview);
        assert_eq!(catalog.targets[1].target.status, TargetStatus::Revoked);
        assert_eq!(catalog.targets[TIMERS_NEW].release_notes.len(), 2);
        assert!(catalog.targets[3].release_notes.is_empty());
    }

    #[test]
    fn envelopes_have_their_own_version_and_domain() {
        let payload = br#"{"formatVersion":2}"#;
        let signature = [7u8; 64];
        let bytes = encode_envelope("overcrow-widgets-2026-01", payload, &signature);
        let envelope = open_envelope(&bytes).expect("v2 envelope");
        assert_eq!(envelope.payload, payload);
        assert_eq!(envelope.signature, signature);
        assert!(
            envelope
                .signed_message()
                .starts_with(b"OverCrow widget catalog v2\0")
        );
        assert_ne!(CATALOG_V2_DOMAIN, crate::catalog::CATALOG_DOMAIN);
        assert_ne!(CATALOG_V2_DOMAIN, crate::catalog::SEED_DOMAIN);

        let v1 = crate::catalog::encode_envelope("overcrow-widgets-2026-01", payload, &signature);
        assert_eq!(open_envelope(&v1), Err(CatalogV2Error::FormatVersion));
        assert_eq!(
            crate::catalog::open_envelope(&bytes, crate::catalog::Document::Catalog),
            Err(crate::catalog::CatalogError::FormatVersion)
        );
        let text = String::from_utf8(bytes).expect("ASCII");
        let extra = text.replacen("{", "{\"extra\":1,", 1);
        assert_eq!(
            open_envelope(extra.as_bytes()),
            Err(CatalogV2Error::Envelope)
        );
        let upper = text.replacen("overcrow-widgets-2026-01", "OverCrow", 1);
        assert_eq!(open_envelope(upper.as_bytes()), Err(CatalogV2Error::KeyId));
        let huge = vec![b' '; MAX_CATALOG_V2_BYTES_FOR_TESTS + 1];
        assert_eq!(open_envelope(&huge), Err(CatalogV2Error::EnvelopeSize));
    }

    const MAX_CATALOG_V2_BYTES_FOR_TESTS: usize =
        crate::limits::MAX_CATALOG_V2_BYTES.value as usize;

    #[test]
    fn payload_versions_and_validity() {
        refused(CatalogV2Error::FormatVersion, |c| {
            c["formatVersion"] = json!(1)
        });
        refused(CatalogV2Error::Sequence, |c| c["sequence"] = json!(0));
        refused(CatalogV2Error::Time, |c| {
            c["expiresAt"] = json!("2027-02-01T10:00:00Z")
        });
        refused(CatalogV2Error::Expired, |c| {
            c["generatedAt"] = json!("2026-08-01T00:00:00Z");
            c["expiresAt"] = json!("2026-10-01T00:00:00Z");
        });
        refused(CatalogV2Error::Payload, |c| {
            c.as_object_mut().expect("payload").remove("widgets");
        });
        // The development origin uses its own base and, like v1, no
        // lifetime bound.
        let mut long = valid();
        long["expiresAt"] = json!("2027-06-01T00:00:00Z");
        let text = serde_json::to_string(&long)
            .expect("payload")
            .replace(PRODUCTION_BASE_URL, DEVELOPMENT_BASE_URL);
        assert!(validate_catalog(text.as_bytes(), now(), Origin::Development, &[]).is_ok());
        assert_eq!(
            validate_catalog(text.as_bytes(), now(), Origin::Production, &[]).map(|_| ()),
            Err(CatalogV2Error::Time)
        );
        let bytes = serde_json::to_vec(&valid()).expect("payload");
        assert_eq!(
            validate_catalog(&bytes, now(), Origin::Development, &[]).map(|_| ()),
            Err(CatalogV2Error::Preview)
        );
    }

    #[test]
    fn categories_come_from_the_catalog() {
        refused(CatalogV2Error::Category, |c| {
            c["categories"].as_array_mut().expect("list").pop();
        });
        refused(CatalogV2Error::Category, |c| {
            let first = c["categories"][0].clone();
            c["categories"].as_array_mut().expect("list").push(first);
        });
        refused(CatalogV2Error::Category, |c| {
            c["categories"][0]["labels"] = json!({"fr": "Outils de jeu"});
        });
        refused(CatalogV2Error::Category, |c| {
            c["categories"][0]["id"] = json!("Game-Tools")
        });
        refused(CatalogV2Error::Limit, |c| {
            let list = c["categories"].as_array_mut().expect("list");
            for index in 0..26 {
                list.push(json!({"id": format!("extra-{index}"), "labels": {"en": "Extra"}}));
            }
        });
        // A new category works without a new application.
        let mut payload = valid();
        payload["categories"].as_array_mut().expect("list").insert(
            0,
            json!({"id": "racing", "labels": {"en": "Racing", "fr": "Course"}}),
        );
        payload["widgets"][TIMERS]["listing"]["category"] = json!("racing");
        let catalog = check(&payload).expect("new category");
        assert_eq!(catalog.widgets[TIMERS].listing.category, "racing");
        refused(CatalogV2Error::CategoryRef, |c| {
            c["widgets"][TIMERS]["listing"]["category"] = json!("racing");
        });
    }

    #[test]
    fn publishers_hold_their_domains_alone() {
        refused(CatalogV2Error::Publisher, |c| {
            let first = c["publishers"][1].clone();
            c["publishers"].as_array_mut().expect("list").push(first);
        });
        refused(CatalogV2Error::Publisher, |c| {
            c["publishers"][1]["handle"] = json!("Raidforge")
        });
        refused(CatalogV2Error::Publisher, |c| {
            c["publishers"][1]["verifiedDomain"] = json!("raidforge.com");
        });
        refused(CatalogV2Error::Publisher, |c| {
            c["publishers"][1]["name"] = json!("Raid\u{202e}egrof");
        });
        refused(CatalogV2Error::Publisher, |c| {
            c["publishers"][1]["name"] = json!(" Raidforge")
        });
        refused(CatalogV2Error::Domain, |c| {
            c["publishers"][2]["domains"] = json!(["raidforge.gg"]);
        });
        refused(CatalogV2Error::Domain, |c| {
            c["publishers"][2]["domains"] = json!(["eu.raidforge.gg"]);
        });
        refused(CatalogV2Error::Domain, |c| {
            c["publishers"][2]["domains"] = json!(["store.playervox.com"]);
        });
        refused(CatalogV2Error::Domain, |c| {
            c["publishers"][1]["domains"] = json!(["raidforge.gg", "raidforge.gg"]);
        });
        refused(CatalogV2Error::Domain, |c| {
            c["publishers"][1]["domains"] = json!(["gg"])
        });
        // One publisher may hold nested domains of its own.
        let mut payload = valid();
        payload["publishers"][1]["domains"] = json!(["raidforge.gg", "eu.raidforge.gg"]);
        assert!(check(&payload).is_ok());
        // Reserved handles are a registration policy, not a catalog rule.
        let mut payload = valid();
        payload["publishers"][2]["handle"] = json!("admin");
        payload["widgets"][2]["publisher"] = json!("admin");
        payload["widgets"][2]["id"] = json!("admin.focus");
        payload["targets"][3] = target("admin.focus", "0.3.0", 0xd1, false);
        assert!(check(&payload).is_ok());
    }

    #[test]
    fn widgets_belong_to_their_publisher() {
        refused(CatalogV2Error::PublisherRef, |c| {
            c["widgets"][2]["publisher"] = json!("ghost")
        });
        refused(CatalogV2Error::DuplicateWidget, |c| {
            let first = c["widgets"][2].clone();
            c["widgets"].as_array_mut().expect("list").push(first);
        });
        refused(CatalogV2Error::Ownership, |c| {
            c["widgets"][2]["publisher"] = json!("raidforge")
        });
        refused(CatalogV2Error::Ownership, |c| {
            c["widgets"][TIMERS]["id"] = json!("com.playervox.timers");
            c["targets"][1] = target("com.playervox.timers", "1.1.0", 0xa1, true);
            c["targets"][2] = target("com.playervox.timers", "1.2.0", 0xa2, true);
        });
        refused(CatalogV2Error::Widget, |c| {
            c["widgets"][2]["id"] = json!("Night.Focus")
        });
        refused(CatalogV2Error::BuiltInId, |c| {
            c["widgets"][2]["tags"] = json!(["built-in"])
        });
        // `built-in` needs a reserved ID too, even for the publisher playervox.
        refused(CatalogV2Error::BuiltInId, |c| {
            c["widgets"][0]["id"] = json!("playervox.clock");
            c["widgets"][0]
                .as_object_mut()
                .expect("widget")
                .remove("preview");
            c["targets"][0] = target("playervox.clock", "1.0.0", 0xb1, false);
        });
        refused(CatalogV2Error::BuiltInId, |c| {
            c["publishers"][0]["domains"] = json!(["playervox.com", "valhallab.com"]);
            c["widgets"][0]["id"] = json!("com.valhallab.clock");
            c["widgets"][0]
                .as_object_mut()
                .expect("widget")
                .remove("preview");
            c["targets"][0] = target("com.valhallab.clock", "1.0.0", 0xb1, false);
        });
        refused(CatalogV2Error::Tag, |c| {
            c["widgets"][0]["tags"] = json!(["built-in", "featured"])
        });
        refused(CatalogV2Error::Tag, |c| {
            c["widgets"][0]["tags"] = json!(["built-in", "built-in"])
        });
        refused(CatalogV2Error::Preview, |c| {
            let url = c["widgets"][0]["preview"]["url"]
                .as_str()
                .expect("url")
                .replace("/v2/", "/v1/");
            c["widgets"][0]["preview"]["url"] = json!(url);
        });
        refused(CatalogV2Error::Preview, |c| {
            c["widgets"][0]["preview"]["mediaType"] = json!("image/webp")
        });
    }

    fn listing(payload: &mut Value) -> &mut Value {
        &mut payload["widgets"][TIMERS]["listing"]
    }

    #[test]
    fn listings_follow_the_v2_rules() {
        refused(CatalogV2Error::DefaultLocale, |c| {
            listing(c)["defaultLocale"] = json!("fr")
        });
        refused(CatalogV2Error::Description, |c| {
            let description = listing(c)["description"].as_object_mut().expect("map");
            for locale in [
                "es", "it", "pt", "nl", "pl", "sv", "da", "fi", "nb", "cs", "hu", "ro", "tr", "el",
            ] {
                description.insert(locale.into(), json!("x"));
            }
        });
        refused(CatalogV2Error::Description, |c| {
            listing(c)["description"]["en"] = json!("é".repeat(501));
        });
        refused(CatalogV2Error::Description, |c| {
            listing(c)["description"] = json!({"fr": "Minuteurs"});
        });
        refused(CatalogV2Error::Games, |c| {
            listing(c)["games"] = json!(
                (1..=6)
                    .map(|id| json!({"id": id, "slug": format!("g-{id}"), "name": "Game"}))
                    .collect::<Vec<_>>()
            );
        });
        refused(CatalogV2Error::License, |c| {
            listing(c)["spdxLicense"] = json!("LicenseRef-Autre")
        });
        refused(CatalogV2Error::Support, |c| {
            listing(c)
                .as_object_mut()
                .expect("listing")
                .remove("support");
        });
        refused(CatalogV2Error::Support, |c| {
            listing(c)["support"] =
                json!({"url": "https://raidforge.gg/help", "email": "a@raidforge.gg"});
        });
        refused(CatalogV2Error::Support, |c| {
            listing(c)["support"] = json!({"phone": "+33"})
        });
        refused(CatalogV2Error::PrivacyPolicy, |c| {
            listing(c)
                .as_object_mut()
                .expect("listing")
                .remove("privacyPolicyUrl");
        });
        refused(CatalogV2Error::PrivacyPolicy, |c| {
            listing(c)["privacyPolicyUrl"] = json!("http://raidforge.gg/privacy");
        });
        refused(CatalogV2Error::SourceUrl, |c| {
            c["widgets"][2]["listing"]["sourceUrl"] = json!("http://codeberg.org/nightowl/focus");
        });
        // Only the old listed version uses the network: the policy stays required.
        refused(CatalogV2Error::PrivacyPolicy, |c| {
            listing(c)
                .as_object_mut()
                .expect("listing")
                .remove("privacyPolicyUrl");
            c["targets"][TIMERS_NEW] = target("gg.raidforge.timers", "1.2.0", 0xa2, false);
        });
        // A network permission only on a skipped version needs no policy.
        let mut payload = valid();
        payload["widgets"][TIMERS]["listing"]
            .as_object_mut()
            .expect("listing")
            .remove("privacyPolicyUrl");
        payload["targets"][1]["requires"] = json!(["api-v2"]);
        payload["targets"][TIMERS_NEW] = target("gg.raidforge.timers", "1.2.0", 0xa2, false);
        assert!(check(&payload).is_ok());
        // Without any network version, no policy is needed.
        let mut payload = valid();
        payload["widgets"][TIMERS]["listing"]
            .as_object_mut()
            .expect("listing")
            .remove("privacyPolicyUrl");
        payload["targets"][1] = target("gg.raidforge.timers", "1.1.0", 0xa1, false);
        payload["targets"][TIMERS_NEW] = target("gg.raidforge.timers", "1.2.0", 0xa2, false);
        assert!(check(&payload).is_ok());
    }

    #[test]
    fn targets_follow_the_v2_rules() {
        refused(CatalogV2Error::UnknownWidget, |c| {
            c["targets"].as_array_mut().expect("list").push(target(
                "nightowl.other",
                "1.0.0",
                0xe1,
                false,
            ));
        });
        refused(CatalogV2Error::DuplicateTarget, |c| {
            let first = c["targets"][3].clone();
            c["targets"].as_array_mut().expect("list").push(first);
        });
        refused(CatalogV2Error::Url, |c| {
            let url = c["targets"][3]["package"]["url"]
                .as_str()
                .expect("url")
                .replace("/v2/", "/v1/");
            c["targets"][3]["package"]["url"] = json!(url);
        });
        refused(CatalogV2Error::Status, |c| {
            c["targets"][3]["status"] = json!("pending")
        });
        refused(CatalogV2Error::PackageRef, |c| {
            c["targets"][3]["package"]["size"] = json!(0)
        });
        refused(CatalogV2Error::ReleaseNotes, |c| {
            c["targets"][TIMERS_NEW]["releaseNotes"] = json!({"fr": "Corrections."});
        });
        refused(
            CatalogV2Error::Manifest(crate::manifest::ManifestError::Shape),
            |c| {
                c["targets"][3]["manifest"]["tags"] = json!(["built-in"]);
            },
        );
        // A widget entry without any target is not shown.
        let mut payload = valid();
        payload["targets"].as_array_mut().expect("list").pop();
        let catalog = check(&payload).expect("widget without target hidden");
        assert_eq!(catalog.widgets.len(), 2);
    }

    #[test]
    fn structure_limits() {
        refused(CatalogV2Error::Limit, |c| {
            c["publishers"] = json!(
                (0..1001)
                    .map(|index| json!({"handle": format!("p{index:04}"), "name": "P"}))
                    .collect::<Vec<_>>()
            );
        });
        refused(CatalogV2Error::Limit, |c| {
            c["widgets"] = json!(vec![json!({}); 1001])
        });
        refused(CatalogV2Error::Limit, |c| {
            c["targets"] = json!(vec![json!({}); 2001])
        });
        refused(CatalogV2Error::Domain, |c| {
            c["publishers"][1]["domains"] = json!(
                (0..9)
                    .map(|index| format!("d{index}.raidforge.gg"))
                    .collect::<Vec<_>>()
            );
        });
    }

    #[test]
    fn unknown_members_are_ignored() {
        let mut payload = valid();
        payload["collections"] = json!([{"id": "featured"}]);
        payload["categories"][0]["icon"] = json!("swords");
        payload["publishers"][1]["logo"] = json!({"url": "https://raidforge.gg/logo.png"});
        payload["widgets"][TIMERS]["price"] = json!({"amount": 0});
        payload["widgets"][TIMERS]["listing"]["trailerUrl"] = json!("https://raidforge.gg/trailer");
        payload["widgets"][TIMERS]["listing"]["support"]["hours"] = json!("9-17");
        payload["widgets"][TIMERS]["listing"]["games"][0]["cover"] = json!("x");
        payload["widgets"][0]["preview"]["width"] = json!(800);
        payload["targets"][3]["minimumApp"] = json!("0.7.0");
        payload["targets"][3]["package"]["mirror"] = json!("https://example.com/x");
        assert_eq!(
            check(&payload).expect("unknown members ignored"),
            check(&valid()).expect("valid")
        );
        // Unknown values of known members stay refused.
        refused(CatalogV2Error::Status, |c| {
            c["targets"][3]["status"] = json!("deprecated")
        });
        refused(CatalogV2Error::CategoryRef, |c| {
            c["widgets"][2]["listing"]["category"] = json!("racing");
        });
    }

    #[test]
    fn first_published_at_is_display_information_checked_when_present() {
        // Absent: nothing to show, as from every producer before it.
        let catalog = check(&valid()).expect("valid");
        assert!(
            catalog
                .widgets
                .iter()
                .all(|w| w.first_published_at.is_none())
        );

        let mut payload = valid();
        payload["widgets"][TIMERS]["firstPublishedAt"] = json!("2026-10-05T08:44:00Z");
        // The catalog's own time is the latest allowed: a widget entering now.
        payload["widgets"][0]["firstPublishedAt"] = json!("2026-11-02T10:00:00Z");
        let catalog = check(&payload).expect("valid");
        assert_eq!(
            catalog.widgets[TIMERS].first_published_at,
            parse_timestamp("2026-10-05T08:44:00Z")
        );
        assert_eq!(
            catalog.widgets[0].first_published_at,
            Some(catalog.generated_at)
        );
        assert_eq!(catalog.widgets[2].first_published_at, None);

        for bad in [
            json!("2026-11-02T10:00:01Z"),
            json!("2026-10-05"),
            json!("2026-10-05T08:44:00+02:00"),
            json!("2026-02-30T00:00:00Z"),
            json!(1_791_189_840),
            json!(null),
        ] {
            refused(CatalogV2Error::FirstPublished, |c| {
                c["widgets"][TIMERS]["firstPublishedAt"] = bad.clone()
            });
        }
        // A skipped widget's date is never read.
        let mut payload = valid();
        payload["widgets"][TIMERS]["requires"] = json!(["entitlement"]);
        payload["widgets"][TIMERS]["firstPublishedAt"] = json!("soon");
        assert!(check(&payload).is_ok());
    }

    #[test]
    fn requires_skips_entries_it_cannot_honour() {
        // A target needing an unknown feature is skipped, even if not valid v2.
        let mut payload = valid();
        payload["targets"]
            .as_array_mut()
            .expect("list")
            .push(json!({"requires": ["entitlement"], "manifest": {"apiVersion": 2}}));
        let catalog = check(&payload).expect("target skipped");
        assert_eq!(catalog.targets.len(), 4);

        // A widget needing an unknown feature is skipped with its targets.
        let mut payload = valid();
        payload["widgets"][2] = json!({
            "id": "nightowl.focus",
            "requires": ["entitlement"],
            "publisher": "someone-not-listed",
            "listing": {"price": 3}
        });
        let catalog = check(&payload).expect("widget skipped");
        assert_eq!(catalog.widgets.len(), 2);
        assert_eq!(catalog.targets.len(), 3);
        assert!(
            catalog
                .targets
                .iter()
                .all(|t| t.target.manifest.id != "nightowl.focus")
        );
        // Its targets are skipped by ID, before their manifest is read.
        payload["targets"][3]["manifest"]["apiVersion"] = json!(2);
        payload["targets"][3]["manifest"]["entry"] = json!("logic.wasm");
        assert_eq!(check(&payload).expect("targets skipped").targets.len(), 3);

        // A widget whose only target is skipped is not shown.
        let mut payload = valid();
        payload["targets"][3]["requires"] = json!(["api-v2"]);
        let catalog = check(&payload).expect("widget without target hidden");
        assert_eq!(catalog.widgets.len(), 2);

        // A malformed `requires` never refuses the catalog: the entry is
        // skipped, the safe reading of a requirement this reader cannot parse.
        let nine: Vec<String> = (0..9).map(|index| format!("f{index}")).collect();
        for requires in [
            json!(["Bad Name"]),
            json!(["catalog.entitlement"]),
            json!(["a", "a"]),
            json!(nine),
            json!("entitlement"),
            json!(null),
            json!({"feature": "entitlement"}),
            json!([3]),
        ] {
            let mut payload = valid();
            payload["targets"][3]["requires"] = requires.clone();
            let catalog = check(&payload).expect("target skipped");
            assert_eq!(catalog.targets.len(), 3, "{requires}");
            let mut payload = valid();
            payload["widgets"][2]["requires"] = requires.clone();
            let catalog = check(&payload).expect("widget skipped");
            assert_eq!(catalog.widgets.len(), 2, "{requires}");
            // A version of a skipped widget is skipped whatever its own
            // `requires`.
            payload["targets"][3]["requires"] = requires.clone();
            assert_eq!(check(&payload).expect("skipped").targets.len(), 3);
        }
        // An empty list requires nothing.
        let mut payload = valid();
        payload["targets"][3]["requires"] = json!([]);
        payload["widgets"][2]["requires"] = json!([]);
        assert_eq!(
            check(&payload).expect("empty requires"),
            check(&valid()).expect("valid")
        );
        refused(CatalogV2Error::Widget, |c| {
            c["widgets"][2] = json!({"id": "Bad", "requires": ["entitlement"]});
        });
        refused(CatalogV2Error::DuplicateWidget, |c| {
            c["widgets"]
                .as_array_mut()
                .expect("list")
                .push(json!({"id": "nightowl.focus", "requires": ["entitlement"]}));
        });
    }

    /// `nightowl.focus` 0.3.0 with a key account (`account-key`).
    fn with_account(payload: &mut Value, requires: Option<Value>) {
        payload["widgets"][2]["listing"]["privacyPolicyUrl"] =
            json!("https://nightowl.example/privacy");
        let target = &mut payload["targets"][3];
        target["manifest"]["permissions"] = json!({
            "accounts": [{
                "id": "runlog",
                "name": "Run Log",
                "mode": "key",
                "origins": ["https://api.runlog.example"],
                "send": {"header": "X-Api-Key"},
                "key": {
                    "format": {"charset": "hex", "minLength": 32, "maxLength": 32},
                    "page": "https://runlog.example/settings/api"
                }
            }],
            "network": [{
                "origin": "https://api.runlog.example",
                "method": "GET",
                "path": "/v1/runs",
                "account": "runlog"
            }]
        });
        if let Some(requires) = requires {
            target["requires"] = requires;
        }
    }

    /// `nightowl.focus` 0.3.0 naming the Steam service (`service-steam`).
    fn with_service(payload: &mut Value, requires: Option<Value>) {
        payload["widgets"][2]["listing"]["privacyPolicyUrl"] =
            json!("https://nightowl.example/privacy");
        let target = &mut payload["targets"][3];
        target["manifest"]["permissions"] = json!({
            "accounts": [{"service": "steam"}],
            "network": [{
                "origin": "https://api.steampowered.com",
                "method": "GET",
                "path": "/ISteamUser/GetPlayerSummaries/v2/",
                "account": "steam"
            }]
        });
        if let Some(requires) = requires {
            target["requires"] = requires;
        }
    }

    fn has_focus(catalog: &CatalogV2) -> bool {
        catalog
            .targets
            .iter()
            .any(|target| target.target.manifest.id == "nightowl.focus")
    }

    #[test]
    fn the_reader_passes_the_features_it_supports() {
        assert_eq!(
            KNOWN_FEATURES,
            [
                "account-key",
                "account-oauth",
                "service-steam",
                "service-twitch",
                "network-file-param",
                "menu-closes",
                "twitch-events",
                "open-links",
                "steam-events",
                "active-game",
                "steam-local-achievements",
                "game-events-warframe",
                "game-events-poe2",
                "user-accent",
                "user-accent-roles",
                "game-events-warframe-relic-rewards",
                "on-demand"
            ]
        );
        let mut payload = valid();
        with_account(&mut payload, Some(json!(["account-key"])));
        // A reader that does not announce the feature skips the target and
        // keeps the catalog; the widget left without a version is hidden.
        let catalog = check_with(&payload, &[]).expect("skipped, not refused");
        assert!(!has_focus(&catalog));
        assert_eq!(catalog.widgets.len(), 2);
        let catalog = check_with(&payload, &["account-oauth"]).expect("skipped");
        assert!(!has_focus(&catalog));
        // A reader that announces it keeps it.
        let catalog = check_with(&payload, &["account-key"]).expect("kept");
        assert!(has_focus(&catalog));
        assert_eq!(catalog.widgets.len(), 3);
        let catalog = check_with(&payload, KNOWN_FEATURES).expect("kept");
        assert!(has_focus(&catalog));
    }

    /// A widget whose new version follows the roles of the user's accent
    /// (`"accent": "user-roles"`): a reader that announces only the first
    /// accent feature, as PlayerVox OverCrow 0.11 and 0.12 do, skips that
    /// version and keeps the one before it; it never gets a style it could
    /// not resolve.
    #[test]
    fn an_older_reader_keeps_the_version_before_the_accent_roles() {
        let mut payload = valid();
        payload["targets"][TIMERS]["status"] = json!("verified");
        let new = &mut payload["targets"][TIMERS_NEW];
        new["manifest"]["accent"] = json!("user-roles");
        new["requires"] = json!(["user-accent", "user-accent-roles"]);
        let versions = |catalog: &CatalogV2| -> Vec<String> {
            catalog
                .targets
                .iter()
                .filter(|target| target.target.manifest.id == "gg.raidforge.timers")
                .map(|target| target.target.manifest.version.to_string())
                .collect()
        };
        for older in [&[][..], &["user-accent"], &["user-accent", "active-game"]] {
            let catalog = check_with(&payload, older).expect("skipped, not refused");
            assert_eq!(versions(&catalog), ["1.1.0"], "{older:?}");
            assert_eq!(catalog.widgets.len(), 3, "{older:?}");
        }
        let catalog = check_with(&payload, &["user-accent", "user-accent-roles"]).expect("kept");
        assert_eq!(versions(&catalog), ["1.1.0", "1.2.0"]);
        // A target that declares the roles without naming their feature is
        // a producer error: no reader takes it, so none takes it for the
        // reduced form.
        payload["targets"][TIMERS_NEW]["requires"] = json!(["user-accent"]);
        for reader in [&["user-accent"][..], KNOWN_FEATURES] {
            let catalog = check_with(&payload, reader).expect("skipped");
            assert_eq!(versions(&catalog), ["1.1.0"], "{reader:?}");
        }
    }

    #[test]
    fn a_service_target_needs_the_services_feature() {
        let mut payload = valid();
        with_service(&mut payload, Some(json!(["service-steam"])));
        for supported in [&[][..], &["account-key"], &["service-twitch"]] {
            let catalog = check_with(&payload, supported).expect("skipped, not refused");
            assert!(!has_focus(&catalog), "{supported:?}");
        }
        let catalog = check_with(&payload, &["service-steam"]).expect("kept");
        assert!(has_focus(&catalog));
        // A target that names the service without its feature is skipped.
        for requires in [None, Some(json!(["account-key"]))] {
            let mut payload = valid();
            with_service(&mut payload, requires.clone());
            let catalog = check_with(&payload, KNOWN_FEATURES).expect("skipped");
            assert!(!has_focus(&catalog), "{requires:?}");
        }
    }

    #[test]
    fn a_target_whose_manifest_needs_more_than_its_requires_is_skipped() {
        for requires in [None, Some(json!([])), Some(json!(["account-oauth"]))] {
            let mut payload = valid();
            with_account(&mut payload, requires.clone());
            let catalog = check_with(&payload, KNOWN_FEATURES).expect("skipped, not refused");
            assert!(!has_focus(&catalog), "{requires:?}");
        }
    }

    #[test]
    fn a_widget_whose_requires_is_not_held_is_skipped_with_its_targets() {
        let mut payload = valid();
        with_account(&mut payload, Some(json!(["account-key"])));
        payload["widgets"][2]["requires"] = json!(["account-key"]);
        let catalog = check_with(&payload, &[]).expect("skipped");
        assert_eq!(catalog.widgets.len(), 2);
        assert!(!has_focus(&catalog));
        let catalog = check_with(&payload, &["account-key"]).expect("kept");
        assert!(has_focus(&catalog));
    }
}
