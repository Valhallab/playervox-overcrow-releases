//! `manifest.json` v1 (P0.5): widget identity, version, name, sizing, the
//! optional VM heap request, permissions and the `wrapper` section.
//!
//! The manifest is creator-authored and hashed into the package ledger. The
//! host, the CLI and the Studio validate it with [`validate_manifest`]; the
//! catalog repeats the same object and the host requires the two to be equal.
//! Any other shape, including a Web API manifest, is rejected.

use std::collections::BTreeSet;

use serde_json::{Map, Value};

use crate::accounts::{Account, validate_account_routes, validate_accounts};
use crate::catalog_v2::{FEATURE_ACTIVE_GAME, FEATURE_NETWORK_FILE_PARAM};
use crate::game_events::game_event_feature;
use crate::json::{has_exact_fields, integer_in, parse_strict};
use crate::limits::{
    MAX_ACCOUNTS, MAX_DNS_LABEL_BYTES, MAX_DNS_NAME_BYTES, MAX_ENUM_VALUE_BYTES, MAX_ENUM_VALUES,
    MAX_FILE_EXTENSION_BYTES, MAX_FILE_EXTENSIONS, MAX_FILE_PARAMETER_BYTES, MAX_GAME_EVENTS,
    MAX_HTTP_DECLARED_RESPONSE_BYTES, MAX_LINK_RULES, MAX_MANIFEST_BYTES, MAX_NETWORK_PATH_BYTES,
    MAX_NETWORK_RULES, MAX_ON_DEMAND_HEIGHT, MAX_ON_DEMAND_MARGIN, MAX_PARAMETER_NAME_BYTES,
    MAX_PATH_PARAMS, MAX_QUERY_PARAMS,
    MAX_SLUG_PARAMETER_BYTES, MAX_STRING_PARAMETER_BYTES, MAX_WIDGET_EDGE_PX, MAX_WIDGET_ID_BYTES,
    MAX_WIDGET_NAME_CHARS, MIN_WIDGET_ID_BYTES, VM_HEAP_BYTES, VM_MAX_HEAP_BYTES,
};
use crate::links::{FEATURE_OPEN_LINKS, LinkRule, validate_links};
use crate::model::{Field, ValueType, field, is_keyword};
use crate::on_demand::{
    FEATURE_ON_DEMAND, FRAME_FIELDS, ON_DEMAND_FEATURES, ON_DEMAND_FIELDS, OnDemand, Side,
    input_fields,
};
use crate::permissions::{
    CAPABILITIES, NETWORK_RULE_FIELDS, PARAMETER_CONSTRAINTS, capability_named,
};
use crate::tokens::AccentDeclaration;
use crate::version::Version;
use crate::wrapper::{HOST_FEATURES, valid_label_text, validate_wrapper};

const MIB: u64 = 1024 * 1024;
const MAX_SAFE_INTEGER: i64 = (1 << 53) - 1;

/// The only manifest document version.
pub const MANIFEST_SCHEMA_VERSION: i64 = 1;

/// IDs of this prefix are reserved for packages signed by PlayerVox: local
/// (sideloaded) installs cannot use them, and only they can carry the
/// `built-in` catalog tag.
pub const RESERVED_ID_PREFIX: &str = "com.playervox";

pub const MANIFEST_FIELDS: &[Field] = &[
    Field::required(
        "schemaVersion",
        ValueType::Integer { min: 1, max: 1 },
        "Manifest document version.",
    ),
    Field::required(
        "apiVersion",
        ValueType::Integer { min: 1, max: 1 },
        "Widget API version; selects this schema.",
    ),
    Field::required(
        "id",
        ValueType::Record("widget ID"),
        "Widget ID, `MIN_WIDGET_ID_BYTES`..=`MAX_WIDGET_ID_BYTES`: at least two dot-separated segments of `[a-z0-9-]`, each at most `MAX_DNS_LABEL_BYTES` and not starting or ending with `-`; `<handle>.<name>` with the publisher's handle, or a domain the publisher verified, reversed, then a name. `com.playervox` and `com.playervox.*` are reserved for packages signed by PlayerVox.",
    ),
    Field::required(
        "version",
        ValueType::Record("version"),
        "SemVer 2.0.0 `MAJOR.MINOR.PATCH[-PRERELEASE]` in canonical form, at most `MAX_VERSION_BYTES`; build metadata is rejected.",
    ),
    Field::required(
        "name",
        ValueType::Record("WidgetName"),
        "Localized widget name shown by the host.",
    ),
    Field::required(
        "sizing",
        ValueType::Record("Sizing"),
        "Size and fit rules applied by the wrapper.",
    ),
    Field::optional(
        "vm",
        ValueType::Record("VmRequest"),
        "VM budget request; absent means the defaults.",
    ),
    Field::optional(
        "permissions",
        ValueType::Record("Permissions"),
        "Requested permissions; absent means none.",
    ),
    Field::optional(
        "wrapper",
        ValueType::Record("wrapper"),
        "Widget rows of the host options menu.",
    ),
    Field::optional(
        "accent",
        ValueType::Keyword(AccentDeclaration::VALUES),
        "`user-roles`: the widget follows the user's accent colour, with the `--color-user-accent…` tokens of every role, the host value `userAccent`, and the controls PlayerVox OverCrow draws in that colour. `user`, the reduced form: only the `--color-user-accent` and `--color-on-user-accent` tokens and `userAccent`. Absent, it gets none of them. No permission: any widget may declare it. Needs the catalog feature `user-accent`, and `user-accent-roles` for `user-roles`.",
    ),
    Field::optional(
        "requires",
        ValueType::Record("host features"),
        "Distinct host data sources the widget cannot work without, as in a `wrapper.menu` row's `requires`. On a machine that lacks one, the host neither starts nor shows the widget and keeps its layout; the widget comes back when the source does.",
    ),
    Field::optional(
        "onDemand",
        ValueType::Record("OnDemand"),
        "Draws the widget only during a moment of a game its `gameEvents` follow, in a frame beside what the game shows, in game interface units: while the relic reward screen is open, above or below its cards. No toolbar, options menu, input, fit or resize; `sizing.fit` is `none`. Needs the catalog feature `on-demand`.",
    ),
];

/// `{ "en": …, "fr": … }`, each non-empty, trimmed, without control
/// characters and at most `MAX_WIDGET_NAME_CHARS` characters.
pub const NAME_FIELDS: &[Field] = &[
    Field::required("en", ValueType::Record("name text"), "English name."),
    Field::required("fr", ValueType::Record("name text"), "French name."),
];

pub const SIZING_FIELDS: &[Field] = &[
    Field::required(
        "fit",
        ValueType::Keyword(&["none", "both", "height"]),
        "Content fitting the widget supports: `both` axes, `height` only, or `none`. Manual resizing is always available.",
    ),
    Field::optional(
        "defaultMode",
        ValueType::Keyword(&["fit", "manual"]),
        "Mode of a new layout; default `fit` when `fit` is not `none`, else `manual`. `fit` with `fit: none` is rejected.",
    ),
    Field::required(
        "preferred",
        ValueType::Record("Dimensions"),
        "Initial size; within `min` and `max`.",
    ),
    Field::required("min", ValueType::Record("Dimensions"), "Smallest size."),
    Field::required("max", ValueType::Record("Dimensions"), "Largest size."),
];

const EDGE: ValueType = ValueType::Integer {
    min: 1,
    max: MAX_WIDGET_EDGE_PX.value as i64,
};

pub const DIMENSION_FIELDS: &[Field] = &[
    Field::required("width", EDGE, "Logical px."),
    Field::required("height", EDGE, "Logical px."),
];

pub const VM_FIELDS: &[Field] = &[Field::required(
    "heapMiB",
    ValueType::Integer {
        min: (VM_HEAP_BYTES.value / MIB) as i64,
        max: (VM_MAX_HEAP_BYTES.value / MIB) as i64,
    },
    "QuickJS heap ceiling in MiB, from `VM_HEAP_BYTES` to `VM_MAX_HEAP_BYTES`. The VM process ceiling (`VM_PROCESS_MEMORY_BYTES`) does not change.",
)];

pub const PERMISSION_FIELDS: &[Field] = &[
    Field::optional(
        "accounts",
        ValueType::ListOf("Account", &MAX_ACCOUNTS),
        "The user's account on a third-party service, which the host keeps and adds to the network rules that name it; the widget never sees the secret. Present only with one entry: a declared account, or an integrated service the widget names. With an account, every network rule targets one of its origins, and no sensitive capability or `clipboardWrite` is allowed.",
    ),
    Field::optional(
        "network",
        ValueType::ListOf("NetworkRule", &MAX_NETWORK_RULES),
        "Distinct network rules.",
    ),
    Field::optional(
        "links",
        ValueType::ListOf("LinkRule", &MAX_LINK_RULES),
        "Web pages the widget may open in the user's browser with `links.open`, after a click: distinct rules, none covering another of its origin. Not with a sensitive capability; with an account, only on the account's service. Needs the catalog feature `open-links`.",
    ),
    Field::optional(
        "storage",
        ValueType::Bool,
        "Host key-value storage; default `false`.",
    ),
    Field::optional(
        "clipboardWrite",
        ValueType::Bool,
        "Clipboard text writes; default `false`.",
    ),
    Field::optional(
        "gameEvents",
        ValueType::ListOf("game event", &MAX_GAME_EVENTS),
        "Distinct game event features, each `<game>.<feature>`: `warframe.location`, `warframe.mission`, `warframe.progress`, `warframe.squad`, `warframe.eidolons`, `warframe.world`, `warframe.rewards`, `warframe.relicRewards`, `poe2.builds`, `poe2.passives`.",
    ),
    Field::optional(
        "capabilities",
        ValueType::Record("capability names"),
        "Distinct capabilities of the schema.",
    ),
];

/// Fixed reasons a manifest is rejected. They carry no manifest content.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ManifestError {
    /// Larger than `MAX_MANIFEST_BYTES`.
    Size,
    /// Not one strict JSON document (duplicate key, byte-order mark, syntax).
    Json,
    /// Wrong JSON type, missing field or unknown field.
    Shape,
    SchemaVersion,
    ApiVersion,
    Id,
    Version,
    Name,
    Sizing,
    VmHeap,
    NetworkRule,
    GameEvent,
    Capability,
    /// A sensitive capability together with `network`, `links` or
    /// `clipboardWrite`.
    SensitiveEgress,
    /// `permissions.links`: more than `MAX_LINK_RULES`, a rule outside its
    /// grammar, or a rule that repeats or covers another of its origin.
    LinkRule,
    /// With an account, a link rule outside the account's service: not
    /// under an integrated service's domains, or not on the host of a
    /// declared account's origins, key page or sign-in page.
    AccountLink,
    Wrapper,
    /// `requires` is not a list of distinct host features.
    Requires,
    /// `accent` is neither `"user-roles"` nor `"user"`.
    Accent,
    /// `permissions.accounts`: more than one account, or a declaration
    /// outside its grammar, or a `send.query` a route of the account
    /// declares.
    Account,
    /// With an account, a network rule whose origin is not one of the
    /// account's `origins`.
    AccountOrigin,
    /// Two rules of the same origin and method that may match one URL name
    /// different accounts (or one names none).
    AccountOverlap,
    /// A network rule on a declared OAuth endpoint.
    AccountEndpoint,
    /// An OAuth scope that would hand the broadcast key to the widget.
    AccountScope,
    /// A declared account that takes the ID, the name or an origin of an
    /// integrated service: the widget names the service instead.
    AccountService,
    /// With an integrated service, a network rule its guards refuse: a
    /// method other than the service's, or a path outside its allowed
    /// prefixes or that may reach a refused one.
    ServiceRoute,
    /// `onDemand`: `during` is not a feature drawn on demand, or the
    /// frame's side, margin or height is out of its words or bounds.
    OnDemand,
    /// `onDemand.during` names a feature `permissions.gameEvents` does not
    /// list.
    OnDemandEvent,
    /// With `onDemand`, a `sizing` that fits or resizes the widget, or a
    /// frame height outside `sizing.min.height..=max.height`.
    OnDemandSizing,
    /// With `onDemand`, something that needs the toolbar, a click or an
    /// account panel (`on_demand::input_fields`).
    OnDemandInput,
}

impl ManifestError {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Size => "size",
            Self::Json => "json",
            Self::Shape => "shape",
            Self::SchemaVersion => "schema_version",
            Self::ApiVersion => "api_version",
            Self::Id => "id",
            Self::Version => "version",
            Self::Name => "name",
            Self::Sizing => "sizing",
            Self::VmHeap => "vm_heap",
            Self::NetworkRule => "network_rule",
            Self::GameEvent => "game_event",
            Self::Capability => "capability",
            Self::SensitiveEgress => "sensitive_egress",
            Self::LinkRule => "link_rule",
            Self::AccountLink => "account_link",
            Self::Wrapper => "wrapper",
            Self::Requires => "requires",
            Self::Accent => "accent",
            Self::Account => "account",
            Self::AccountOrigin => "account_origin",
            Self::AccountOverlap => "account_overlap",
            Self::AccountEndpoint => "account_endpoint",
            Self::AccountScope => "account_scope",
            Self::AccountService => "account_service",
            Self::ServiceRoute => "service_route",
            Self::OnDemand => "on_demand",
            Self::OnDemandEvent => "on_demand_event",
            Self::OnDemandSizing => "on_demand_sizing",
            Self::OnDemandInput => "on_demand_input",
        }
    }
}

/// A validated manifest. `value` is the exact validated object, compared
/// with the catalog's copy.
#[derive(Clone, Debug, PartialEq)]
pub struct Manifest {
    pub id: String,
    pub version: Version,
    /// Heap ceiling granted to the VM: the request, or `VM_HEAP_BYTES`.
    pub heap_bytes: u64,
    pub permissions: Permissions,
    /// Host data sources the widget needs (`requires`); empty when absent.
    pub requires: BTreeSet<&'static str>,
    /// `accent`: whether, and how far, the widget follows the user's accent
    /// colour.
    pub accent: AccentDeclaration,
    /// The declared third-party account, at most `MAX_ACCOUNTS`.
    pub accounts: Vec<Account>,
    /// `onDemand`: the moment that draws the widget and its frame.
    pub on_demand: Option<OnDemand>,
    pub value: Value,
}

impl Manifest {
    pub fn has_reserved_id(&self) -> bool {
        is_reserved_id(&self.id)
    }

    /// The catalog v2 features a reader must support to run this manifest
    /// (`account-key`, `account-oauth`, or the integrated service's
    /// `service-steam`…, `network-file-param` for a network rule with a
    /// `file` parameter, `menu-closes` for a menu row that names
    /// `closesMenu`, `twitch-events` for a Twitch declaration that lists
    /// `events` (`steam-events` for Steam's), `steam-local-achievements`
    /// for a Steam declaration that lists `local` `achievements`,
    /// `open-links` for `permissions.links`, `active-game` for
    /// `game.read` or the PlayerVox score beside a way out,
    /// `game-events-warframe` for a `warframe.*` game event but
    /// `game-events-warframe-relic-rewards` for `warframe.relicRewards`,
    /// `game-events-poe2` for a `poe2.*` one, `on-demand` for `onDemand`,
    /// and `user-accent` for `accent`, with `user-accent-roles` for
    /// `"accent": "user-roles"`); empty for a manifest without any.
    pub fn features(&self) -> BTreeSet<&'static str> {
        let mut features: BTreeSet<&'static str> = self
            .accounts
            .iter()
            .map(|account| match account.service {
                Some(service) => service.feature,
                None => account.mode.feature(),
            })
            .collect();
        features.extend(self.accounts.iter().filter_map(|account| {
            account
                .service
                .filter(|_| !account.events.is_empty())
                .and_then(|service| service.events_feature)
        }));
        features.extend(
            self.accounts
                .iter()
                .flat_map(|account| account.local.iter().map(|local| local.feature)),
        );
        let rules = self.value["permissions"]["network"].as_array();
        if rules.is_some_and(|rules| rules.iter().any(uses_file_parameter)) {
            features.insert(FEATURE_NETWORK_FILE_PARAM);
        }
        if crate::wrapper::names_closes_menu(&self.value["wrapper"]) {
            features.insert(crate::wrapper::FEATURE_MENU_CLOSES);
        }
        if !self.permissions.links.is_empty() {
            features.insert(FEATURE_OPEN_LINKS);
        }
        let permissions = &self.permissions;
        let way_out = !permissions.network.is_empty()
            || !permissions.links.is_empty()
            || permissions.clipboard_write
            || !self.accounts.is_empty();
        if permissions.capabilities.contains("game.read")
            || (permissions.capabilities.contains("playervox.score.read") && way_out)
        {
            features.insert(FEATURE_ACTIVE_GAME);
        }
        features.extend(
            permissions
                .game_events
                .iter()
                .filter_map(|name| game_event_feature(name))
                .map(|feature| feature.catalog_feature),
        );
        features.extend(self.accent.features());
        if self.on_demand.is_some() {
            features.insert(FEATURE_ON_DEMAND);
        }
        features
    }

    /// The declared account, if any.
    pub fn account(&self) -> Option<&Account> {
        self.accounts.first()
    }
}

/// Requested authority, normalized for comparison between versions.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Permissions {
    /// Each rule in compact JSON with sorted keys.
    pub network: BTreeSet<String>,
    pub storage: bool,
    pub clipboard_write: bool,
    /// The link rules, each `https://host[:port]` and its path prefix.
    pub links: BTreeSet<LinkRule>,
    pub game_events: BTreeSet<String>,
    pub capabilities: BTreeSet<&'static str>,
    /// Each account declaration in compact JSON with sorted keys: any
    /// change of a declaration is a new item.
    pub accounts: BTreeSet<String>,
}

impl Permissions {
    /// Whether `self` requests anything `previous` did not. A widening update
    /// requires explicit consent, even for a `built-in` package (ADR 0001, D7).
    pub fn widens(&self, previous: &Self) -> bool {
        !self.network.is_subset(&previous.network)
            || (self.storage && !previous.storage)
            || (self.clipboard_write && !previous.clipboard_write)
            || !self.links.is_subset(&previous.links)
            || !self.game_events.is_subset(&previous.game_events)
            || !self.capabilities.is_subset(&previous.capabilities)
            || !self.accounts.is_subset(&previous.accounts)
    }

    pub fn has_sensitive_capability(&self) -> bool {
        self.capabilities
            .iter()
            .any(|name| capability_named(name).is_some_and(|capability| capability.sensitive))
    }
}

pub fn is_reserved_id(id: &str) -> bool {
    id == RESERVED_ID_PREFIX
        || id
            .strip_prefix(RESERVED_ID_PREFIX)
            .is_some_and(|rest| rest.starts_with('.'))
}

/// Validates `manifest.json` bytes.
pub fn validate_manifest(bytes: &[u8]) -> Result<Manifest, ManifestError> {
    if bytes.len() as u64 > MAX_MANIFEST_BYTES.value {
        return Err(ManifestError::Size);
    }
    let value = parse_strict(bytes, MAX_MANIFEST_BYTES.value).ok_or(ManifestError::Json)?;
    validate_manifest_value(value)
}

/// Validates a manifest object already parsed strictly (the catalog copy).
pub fn validate_manifest_value(value: Value) -> Result<Manifest, ManifestError> {
    let object = value.as_object().ok_or(ManifestError::Shape)?;
    // Versions first: a legacy or future document reports why it is refused.
    if object.get("schemaVersion").and_then(Value::as_i64) != Some(MANIFEST_SCHEMA_VERSION) {
        return Err(ManifestError::SchemaVersion);
    }
    if object.get("apiVersion").and_then(Value::as_i64) != Some(crate::API_VERSION as i64) {
        return Err(ManifestError::ApiVersion);
    }
    if !has_exact_fields(object, &[MANIFEST_FIELDS]) {
        return Err(ManifestError::Shape);
    }
    let id = object["id"].as_str().ok_or(ManifestError::Shape)?;
    if !valid_widget_id(id) {
        return Err(ManifestError::Id);
    }
    let version = object["version"]
        .as_str()
        .and_then(Version::parse)
        .ok_or(ManifestError::Version)?;
    validate_name(&object["name"])?;
    validate_sizing(&object["sizing"])?;
    let heap_bytes = match object.get("vm") {
        Some(vm) => validate_vm(vm)?,
        None => VM_HEAP_BYTES.value,
    };
    let (permissions, accounts) = match object.get("permissions") {
        Some(permissions) => validate_permissions(permissions)?,
        None => (Permissions::default(), Vec::new()),
    };
    if let Some(wrapper) = object.get("wrapper") {
        validate_wrapper(wrapper).map_err(|_| ManifestError::Wrapper)?;
    }
    let requires = match object.get("requires") {
        Some(requires) => validate_requires(requires)?,
        None => BTreeSet::new(),
    };
    let accent = match object.get("accent") {
        None => AccentDeclaration::None,
        Some(accent) => accent
            .as_str()
            .and_then(AccentDeclaration::from_manifest)
            .ok_or(ManifestError::Accent)?,
    };
    let on_demand = match object.get("onDemand") {
        Some(section) => Some(validate_on_demand(section, &value, &permissions)?),
        None => None,
    };
    Ok(Manifest {
        id: id.to_owned(),
        version,
        heap_bytes,
        permissions,
        requires,
        accent,
        accounts,
        on_demand,
        value,
    })
}

/// `onDemand`: its section, the game event feature it needs, a size only
/// its frame sets, and nothing that needs the toolbar or input.
fn validate_on_demand(
    section: &Value,
    manifest: &Value,
    permissions: &Permissions,
) -> Result<OnDemand, ManifestError> {
    let object = section.as_object().ok_or(ManifestError::Shape)?;
    let frame = object
        .get("frame")
        .and_then(Value::as_object)
        .ok_or(ManifestError::Shape)?;
    if !has_exact_fields(object, &[ON_DEMAND_FIELDS]) || !has_exact_fields(frame, &[FRAME_FIELDS])
    {
        return Err(ManifestError::Shape);
    }
    fn text(value: &Value) -> Result<&str, ManifestError> {
        value.as_str().ok_or(ManifestError::Shape)
    }
    let number = |value: &Value| value.as_i64().ok_or(ManifestError::Shape);
    let (during, side) = (text(&object["during"])?, text(&frame["side"])?);
    let (margin, height) = (number(&frame["margin"])?, number(&frame["height"])?);
    let during = ON_DEMAND_FEATURES
        .iter()
        .find(|feature| **feature == during)
        .ok_or(ManifestError::OnDemand)?;
    let side = match side {
        "above" => Side::Above,
        "below" => Side::Below,
        _ => return Err(ManifestError::OnDemand),
    };
    if !(0..=MAX_ON_DEMAND_MARGIN.value as i64).contains(&margin)
        || !(1..=MAX_ON_DEMAND_HEIGHT.value as i64).contains(&height)
    {
        return Err(ManifestError::OnDemand);
    }
    if !permissions.game_events.contains(*during) {
        return Err(ManifestError::OnDemandEvent);
    }
    // Validated with the manifest: each edge is an integer within bounds.
    let sizing = &manifest["sizing"];
    let edge = |dimensions: &str, axis: &str| sizing[dimensions][axis].as_i64().unwrap_or(0);
    if sizing["fit"] != "none"
        || sizing.get("defaultMode").is_some()
        || !(edge("min", "height")..=edge("max", "height")).contains(&height)
    {
        return Err(ManifestError::OnDemandSizing);
    }
    if !input_fields(manifest).is_empty() {
        return Err(ManifestError::OnDemandInput);
    }
    let width = |dimensions: &str| u32::try_from(edge(dimensions, "width")).unwrap_or(0);
    Ok(OnDemand {
        during,
        side,
        margin: margin as u32,
        height: height as u32,
        min_width: width("min"),
        max_width: width("max"),
    })
}

/// `requires`: a non-empty list of distinct host features.
fn validate_requires(requires: &Value) -> Result<BTreeSet<&'static str>, ManifestError> {
    let list = requires.as_array().ok_or(ManifestError::Shape)?;
    if list.is_empty() || list.len() > HOST_FEATURES.len() {
        return Err(ManifestError::Requires);
    }
    let mut features = BTreeSet::new();
    for feature in list {
        let feature = feature.as_str().ok_or(ManifestError::Requires)?;
        let known = HOST_FEATURES
            .iter()
            .find(|known| **known == feature)
            .ok_or(ManifestError::Requires)?;
        if !features.insert(*known) {
            return Err(ManifestError::Requires);
        }
    }
    Ok(features)
}

/// The widget ID grammar of the Web runtime, kept unchanged: dot-separated
/// labels of `[a-z0-9-]`.
pub fn valid_widget_id(id: &str) -> bool {
    (MIN_WIDGET_ID_BYTES.value..=MAX_WIDGET_ID_BYTES.value).contains(&(id.len() as u64))
        && id.split('.').count() >= 2
        && id.split('.').all(|segment| {
            !segment.is_empty()
                && segment.len() as u64 <= MAX_DNS_LABEL_BYTES.value
                && !segment.starts_with('-')
                && !segment.ends_with('-')
                && segment
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        })
}

fn validate_name(name: &Value) -> Result<(), ManifestError> {
    let object = name.as_object().ok_or(ManifestError::Shape)?;
    if !has_exact_fields(object, &[NAME_FIELDS]) {
        return Err(ManifestError::Shape);
    }
    for field in NAME_FIELDS {
        let text = object[field.name].as_str().ok_or(ManifestError::Shape)?;
        if !valid_label_text(text, MAX_WIDGET_NAME_CHARS.value) {
            return Err(ManifestError::Name);
        }
    }
    Ok(())
}

fn validate_sizing(sizing: &Value) -> Result<(), ManifestError> {
    let object = sizing.as_object().ok_or(ManifestError::Shape)?;
    if !has_exact_fields(object, &[SIZING_FIELDS]) {
        return Err(ManifestError::Shape);
    }
    let fit = object["fit"].as_str().ok_or(ManifestError::Shape)?;
    if !is_keyword(SIZING_FIELDS, "fit", fit) {
        return Err(ManifestError::Sizing);
    }
    if let Some(mode) = object.get("defaultMode") {
        let mode = mode.as_str().ok_or(ManifestError::Sizing)?;
        // `fit` needs something to fit to.
        if !is_keyword(SIZING_FIELDS, "defaultMode", mode) || (mode == "fit" && fit == "none") {
            return Err(ManifestError::Sizing);
        }
    }
    let [preferred, min, max] = ["preferred", "min", "max"].map(|name| dimensions(&object[name]));
    let (preferred, min, max) = (preferred?, min?, max?);
    let ordered = |low: (i64, i64), high: (i64, i64)| low.0 <= high.0 && low.1 <= high.1;
    if !ordered(min, preferred) || !ordered(preferred, max) {
        return Err(ManifestError::Sizing);
    }
    Ok(())
}

fn dimensions(value: &Value) -> Result<(i64, i64), ManifestError> {
    let object = value.as_object().ok_or(ManifestError::Shape)?;
    if !has_exact_fields(object, &[DIMENSION_FIELDS]) {
        return Err(ManifestError::Shape);
    }
    let edge = |name: &str| {
        integer_in(&object[name], 1, MAX_WIDGET_EDGE_PX.value as i64).ok_or(ManifestError::Sizing)
    };
    Ok((edge("width")?, edge("height")?))
}

fn validate_vm(vm: &Value) -> Result<u64, ManifestError> {
    let object = vm.as_object().ok_or(ManifestError::Shape)?;
    if !has_exact_fields(object, &[VM_FIELDS]) {
        return Err(ManifestError::Shape);
    }
    let heap = integer_in(
        &object["heapMiB"],
        (VM_HEAP_BYTES.value / MIB) as i64,
        (VM_MAX_HEAP_BYTES.value / MIB) as i64,
    )
    .ok_or(ManifestError::VmHeap)?;
    Ok(heap as u64 * MIB)
}

fn validate_permissions(permissions: &Value) -> Result<(Permissions, Vec<Account>), ManifestError> {
    let object = permissions.as_object().ok_or(ManifestError::Shape)?;
    if !has_exact_fields(object, &[PERMISSION_FIELDS]) {
        return Err(ManifestError::Shape);
    }
    let flag = |name: &str| match object.get(name) {
        None => Ok(false),
        Some(value) => value.as_bool().ok_or(ManifestError::Shape),
    };
    let list = |name: &str| match object.get(name) {
        None => Ok(&[][..]),
        Some(value) => value
            .as_array()
            .map(Vec::as_slice)
            .ok_or(ManifestError::Shape),
    };

    let accounts = match object.get("accounts") {
        None => Vec::new(),
        Some(accounts) => validate_accounts(accounts)?,
    };

    let rules = list("network")?;
    if rules.len() as u64 > MAX_NETWORK_RULES.value {
        return Err(ManifestError::NetworkRule);
    }
    let mut network = BTreeSet::new();
    for rule in rules {
        validate_network_rule(rule)?;
        // `serde_json` maps keep sorted keys, so this form is canonical.
        if !network.insert(rule.to_string()) {
            return Err(ManifestError::NetworkRule);
        }
    }

    let events = list("gameEvents")?;
    if events.len() as u64 > MAX_GAME_EVENTS.value {
        return Err(ManifestError::GameEvent);
    }
    let mut game_events = BTreeSet::new();
    for event in events {
        let event = event.as_str().ok_or(ManifestError::Shape)?;
        if game_event_feature(event).is_none() || !game_events.insert(event.to_owned()) {
            return Err(ManifestError::GameEvent);
        }
    }

    let mut capabilities = BTreeSet::new();
    for name in list("capabilities")? {
        let name = name.as_str().ok_or(ManifestError::Shape)?;
        let capability = CAPABILITIES
            .iter()
            .find(|capability| capability.name == name)
            .ok_or(ManifestError::Capability)?;
        if !capabilities.insert(capability.name) {
            return Err(ManifestError::Capability);
        }
    }

    let links = validate_links(object.get("links"))?;

    let permissions = Permissions {
        network,
        storage: flag("storage")?,
        clipboard_write: flag("clipboardWrite")?,
        links,
        game_events,
        capabilities,
        accounts: accounts
            .iter()
            .map(|account| account.canonical.clone())
            .collect(),
    };
    // The address of a page leaves the computer like a request does.
    if permissions.has_sensitive_capability()
        && (!permissions.network.is_empty()
            || !permissions.links.is_empty()
            || permissions.clipboard_write)
    {
        return Err(ManifestError::SensitiveEgress);
    }
    // ADR 0009: an account confines the widget to its service, without a
    // sensitive capability or the clipboard.
    if !accounts.is_empty()
        && (permissions.has_sensitive_capability() || permissions.clipboard_write)
    {
        return Err(ManifestError::SensitiveEgress);
    }
    validate_account_routes(&accounts, rules)?;
    if !permissions
        .links
        .iter()
        .all(|rule| accounts.iter().all(|account| account.owns_link(rule)))
    {
        return Err(ManifestError::AccountLink);
    }
    Ok((permissions, accounts))
}

/// One network rule: the exact-route grammar of the Web runtime, kept
/// unchanged.
fn validate_network_rule(rule: &Value) -> Result<(), ManifestError> {
    let invalid = ManifestError::NetworkRule;
    let object = rule.as_object().ok_or(ManifestError::Shape)?;
    if !has_exact_fields(object, &[NETWORK_RULE_FIELDS]) {
        return Err(ManifestError::Shape);
    }
    let origin = object["origin"].as_str().ok_or(invalid)?;
    if !canonical_https_origin(origin) {
        return Err(invalid);
    }
    let method = object["method"].as_str().ok_or(invalid)?;
    if !is_keyword(NETWORK_RULE_FIELDS, "method", method) {
        return Err(invalid);
    }
    let parameters = |name: &str, maximum: u64| match object.get(name) {
        None => Ok(Map::new()),
        Some(Value::Object(map)) if map.len() as u64 <= maximum => Ok(map.clone()),
        Some(_) => Err(invalid),
    };
    let path_params = parameters("pathParams", MAX_PATH_PARAMS.value)?;
    let query_params = parameters("queryParams", MAX_QUERY_PARAMS.value)?;
    // Which declared account it names is checked with the account.
    if object
        .get("account")
        .is_some_and(|account| !account.is_string())
    {
        return Err(invalid);
    }
    if let Some(bound) = object.get("maxResponseBytes")
        && integer_in(bound, 1, MAX_HTTP_DECLARED_RESPONSE_BYTES.value as i64).is_none()
    {
        return Err(invalid);
    }
    let path = object["path"].as_str().ok_or(invalid)?;
    validate_route_path(path, &path_params)?;
    for constraint in path_params.values() {
        validate_constraint(constraint, false)?;
    }
    for (name, constraint) in &query_params {
        if !valid_parameter_name(name) {
            return Err(invalid);
        }
        validate_constraint(constraint, true)?;
    }
    Ok(())
}

fn validate_route_path(path: &str, parameters: &Map<String, Value>) -> Result<(), ManifestError> {
    let invalid = ManifestError::NetworkRule;
    if path.len() as u64 > MAX_NETWORK_PATH_BYTES.value
        || path.len() < 2
        || !path.starts_with('/')
        || !path.is_ascii()
        || path.contains("//")
    {
        return Err(invalid);
    }
    let mut placeholders = BTreeSet::new();
    for segment in path.strip_suffix('/').unwrap_or(path).split('/').skip(1) {
        match segment
            .strip_prefix('{')
            .and_then(|rest| rest.strip_suffix('}'))
        {
            Some(name)
                if valid_parameter_name(name)
                    && placeholders.insert(name)
                    && parameters.contains_key(name) => {}
            None if valid_literal_segment(segment) => {}
            _ => return Err(invalid),
        }
    }
    if placeholders.len() != parameters.len() {
        return Err(invalid);
    }
    Ok(())
}

fn validate_constraint(constraint: &Value, query: bool) -> Result<(), ManifestError> {
    let invalid = ManifestError::NetworkRule;
    let object = constraint.as_object().ok_or(invalid)?;
    let kind = object.get("type").and_then(Value::as_str).ok_or(invalid)?;
    if field(PARAMETER_CONSTRAINTS, kind).is_none() {
        return Err(invalid);
    }
    let expected: &[&str] = match kind {
        "integer" => &["min", "max"],
        "slug" | "string" => &["maxLength"],
        "file" => &["maxLength", "extensions"],
        "enum" => &["values"],
        _ => return Err(invalid),
    };
    let known =
        |key: &str| key == "type" || expected.contains(&key) || (query && key == "required");
    if !object.keys().all(|key| known(key)) || !expected.iter().all(|key| object.contains_key(*key))
    {
        return Err(invalid);
    }
    if object
        .get("required")
        .is_some_and(|required| !required.is_boolean())
    {
        return Err(invalid);
    }
    match kind {
        "integer" => {
            let min = integer_in(&object["min"], 0, MAX_SAFE_INTEGER).ok_or(invalid)?;
            let max = integer_in(&object["max"], 0, MAX_SAFE_INTEGER).ok_or(invalid)?;
            if min > max {
                return Err(invalid);
            }
        }
        "slug" => {
            integer_in(
                &object["maxLength"],
                1,
                MAX_SLUG_PARAMETER_BYTES.value as i64,
            )
            .ok_or(invalid)?;
        }
        "file" => {
            // The shortest file name: one letter, the dot, one letter.
            integer_in(
                &object["maxLength"],
                3,
                MAX_FILE_PARAMETER_BYTES.value as i64,
            )
            .ok_or(invalid)?;
            let extensions = object["extensions"].as_array().ok_or(invalid)?;
            let mut unique = BTreeSet::new();
            if extensions.is_empty() || extensions.len() as u64 > MAX_FILE_EXTENSIONS.value {
                return Err(invalid);
            }
            for extension in extensions {
                let extension = extension.as_str().ok_or(invalid)?;
                if !valid_file_extension(extension) || !unique.insert(extension) {
                    return Err(invalid);
                }
            }
        }
        "string" => {
            if !query {
                return Err(invalid);
            }
            integer_in(
                &object["maxLength"],
                1,
                MAX_STRING_PARAMETER_BYTES.value as i64,
            )
            .ok_or(invalid)?;
        }
        _ => {
            let values = object["values"].as_array().ok_or(invalid)?;
            let mut unique = BTreeSet::new();
            if values.is_empty() || values.len() as u64 > MAX_ENUM_VALUES.value {
                return Err(invalid);
            }
            for value in values {
                let value = value.as_str().ok_or(invalid)?;
                if value.len() as u64 > MAX_ENUM_VALUE_BYTES.value
                    || !valid_literal_segment(value)
                    || !unique.insert(value)
                {
                    return Err(invalid);
                }
            }
        }
    }
    Ok(())
}

/// One extension of a `file` constraint, without its dot: lowercase ASCII
/// letters and digits, as the broker compares it (no case folding).
pub(crate) fn valid_file_extension(extension: &str) -> bool {
    !extension.is_empty()
        && extension.len() as u64 <= MAX_FILE_EXTENSION_BYTES.value
        && extension
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
}

/// Whether a network rule of a manifest value has a `file` parameter.
fn uses_file_parameter(rule: &Value) -> bool {
    ["pathParams", "queryParams"].iter().any(|params| {
        rule[*params].as_object().is_some_and(|params| {
            params
                .values()
                .any(|constraint| constraint["type"] == "file")
        })
    })
}

/// `https://host[:port]` exactly as a URL parser would serialize it: a
/// lowercase DNS name with at least two labels, no IP literal, no default
/// port, no user information, path, query or fragment.
pub(crate) fn canonical_https_origin(origin: &str) -> bool {
    let Some(authority) = origin.strip_prefix("https://") else {
        return false;
    };
    let (host, port) = match authority.split_once(':') {
        Some((host, port)) => (host, Some(port)),
        None => (authority, None),
    };
    let port_valid = port.is_none_or(|port| {
        !port.starts_with('0')
            && port.bytes().all(|byte| byte.is_ascii_digit())
            && port.parse::<u16>().is_ok_and(|port| port != 443)
    });
    let last_label = host.rsplit('.').next().unwrap_or_default();
    // A numeric or hexadecimal last label makes a URL parser read an IPv4 address.
    let ip_like =
        last_label.bytes().all(|byte| byte.is_ascii_digit()) || last_label.starts_with("0x");
    port_valid
        && !ip_like
        && host.len() as u64 <= MAX_DNS_NAME_BYTES.value
        && host.contains('.')
        && host.split('.').all(|label| {
            !label.is_empty()
                && label.len() as u64 <= MAX_DNS_LABEL_BYTES.value
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        })
}

pub(crate) fn valid_parameter_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() as u64 <= MAX_PARAMETER_NAME_BYTES.value
        && name.as_bytes()[0].is_ascii_alphabetic()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
}

pub(crate) fn valid_literal_segment(value: &str) -> bool {
    !value.is_empty()
        && value != "."
        && value != ".."
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-' | b'~'))
}
