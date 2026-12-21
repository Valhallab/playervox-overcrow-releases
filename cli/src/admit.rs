//! `admit`: the static admission a marketplace submission goes through,
//! exactly as the marketplace CI runs it (`docs/review-policy.md`).
//!
//! It never runs the widget's code, `tsc` or any other tool of the project:
//!
//! 1. the source directory is built with the `package` pipeline (every
//!    source, style, logic and package check, then the host's reader);
//! 2. a submitted archive (`--package`), if any, must carry the same
//!    `view.json` bytes as the one compiled from `view.ocml` (ADR 0005);
//! 3. the admission policy: the ID belongs to the publisher (or, without
//!    one, is neither reserved nor an example), the `listing.json` next to
//!    the manifest, the license and the preview;
//! 4. a permission review for the maintainer: sensitive capabilities, the
//!    declared network routes, clipboard writes and storage; with a
//!    previous manifest, the permission keys it adds and the review type;
//!    review hints ([`crate::hints`]) point at what to look at closely.
//!
//! A source ZIP is read by [`crate::sourcetree`] and admitted from the
//! private folder it is written to, exactly as a source folder.
//!
//! The report is readable or JSON. Text from the package or the listing is
//! shown only through [`crate::sanitize`].

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use overcrow_widget_schema::accounts::{Account, AccountMode, ScopeAccess};
use overcrow_widget_schema::catalog::validate_listing;
use overcrow_widget_schema::identifiers::{
    EXAMPLE_HANDLES, HandleError, OwnershipError, id_owner, validate_handle,
};
use overcrow_widget_schema::json::parse_strict;
use overcrow_widget_schema::limits::{
    MAX_HTTP_RESPONSE_BYTES, MAX_MANIFEST_BYTES, MAX_PACKAGE_BYTES, MAX_PREVIEW_BYTES,
};
use overcrow_widget_schema::manifest::{Manifest, validate_manifest};
use overcrow_widget_schema::package::{Package, hex, read_package, sha256};
use overcrow_widget_schema::permissions::capability_named;
use serde_json::{Value, json};

use crate::build;
use crate::diag::{Diagnostic, Report};
use crate::hints;
use crate::permissions;
use crate::project::read_bounded;
use crate::sanitize;
use crate::sources::ID_FORMS;
use crate::sourcetree;

/// The marketplace text of a submission, next to `manifest.json`; never
/// packaged.
pub const LISTING_FILE: &str = "listing.json";
/// Bound of `listing.json`: well above what the Listing bounds allow.
const MAX_LISTING_SOURCE_BYTES: u64 = 64 * 1024;
/// The only license PlayerVox widgets use (ADR 0001, D11).
const PLAYERVOX_LICENSE: &str = "MIT";
/// Version of the JSON report (`report.json` of an admission bundle).
pub const REPORT_FORMAT: u64 = 1;

/// Who submits. A publisher of the creator space owns `<handle>.<name>` IDs
/// and the IDs under its verified domains (`identifiers::id_owner`); only
/// `playervox` may use `com.playervox.*`. `playervox` is trusted as before:
/// the marketplace CI passes `--publisher playervox` for reviewed pushes and
/// pull requests of the releases repository itself, never for a fork, and
/// admits every widget already merged there.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Publisher {
    /// No publisher given: the ID is neither reserved, nor an example, nor
    /// under a handle nobody can register.
    Unknown,
    Handle {
        handle: String,
        domains: Vec<String>,
    },
    /// The widget of a publish key (`submit`): the creator space checked
    /// that the publisher owns its ID when the widget was created, and
    /// checks it again on every build. The manifest must carry that ID.
    Key { handle: String, widget_id: String },
}

impl Publisher {
    pub fn as_str(&self) -> &str {
        match self {
            Self::Unknown => "third-party",
            Self::Handle { handle, .. } | Self::Key { handle, .. } => handle,
        }
    }

    fn is_playervox(&self) -> bool {
        self.as_str() == overcrow_widget_schema::identifiers::PLAYERVOX_HANDLE
    }
}

/// What `listing.json` is to an admission.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ListingPolicy {
    /// Every submission carries its listing (the releases repository).
    Required,
    /// The listing lives in the creator space: a `listing.json` is only a
    /// proposal to import, so its absence is fine and its problems are
    /// warnings that leave it out (`--listing optional`, the builder).
    Optional,
}

impl ListingPolicy {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Required => "required",
            Self::Optional => "optional",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "required" => Some(Self::Required),
            "optional" => Some(Self::Optional),
            _ => None,
        }
    }
}

pub struct Options<'a> {
    pub publisher: Publisher,
    pub listing: ListingPolicy,
    /// The archive a creator submitted, compared with the rebuild.
    pub package: Option<&'a Path>,
    /// The last approved version: a `manifest.json`, a `.ocpkg`, a source
    /// folder or a source ZIP.
    pub previous: Option<&'a Path>,
    /// Build the code map of `logic.js` (`--source-map`).
    pub source_map: bool,
    /// What `sourcetree` read, for a source ZIP.
    pub sources: Option<Value>,
}

/// An admitted submission: the rebuilt archive, the exact listing bytes
/// (none when an optional listing is absent or left out) and the report.
/// Written by `--out` as an admission bundle.
pub struct Admitted {
    pub archive: Vec<u8>,
    pub listing: Option<Vec<u8>>,
    pub report: Value,
    /// The code map of `logic.js`, when asked for; never in the bundle.
    pub source_map: Option<String>,
}

/// What admission found, before the verdict.
struct Findings {
    package: Package,
    archive: Vec<u8>,
    listing_bytes: Option<Vec<u8>>,
    listing: Option<Value>,
    preview: Option<String>,
    reproducible: Option<bool>,
    same_archive: Option<bool>,
    source_map: Option<String>,
    /// The previous version and how the permissions compare with it.
    previous: Option<(Manifest, permissions::Comparison)>,
}

/// Where the submission comes from.
pub enum Input<'a> {
    /// A source directory: rebuilt, then admitted.
    Source(&'a Path),
    /// A bare archive and its listing: every check but the rebuild, which
    /// the marketplace always performs from the reviewed sources.
    Archive {
        package: &'a Path,
        listing: &'a Path,
    },
}

/// The verdict and its report; `admitted` is `None` when an error was found.
pub struct Outcome {
    pub admitted: Option<Admitted>,
    pub report: Value,
}

/// Runs admission. Diagnostics go to `report`, and into the JSON report.
pub fn admit(input: &Input<'_>, options: &Options<'_>, report: &mut Report) -> Outcome {
    let findings = match input {
        Input::Source(root) => rebuild(root, options, report),
        Input::Archive { package, listing } => archive(package, listing, report),
    };
    let Some(mut findings) = findings else {
        return Outcome {
            admitted: None,
            report: refused_before_identity(report, options),
        };
    };
    check_identity(&findings.package.manifest, &options.publisher, report);
    for hint in hints::hints(&findings.package.manifest) {
        report.push(hint);
    }
    if let Some(path) = options.previous {
        findings.previous = compare_previous(path, &findings.package.manifest, report);
    }
    let listing = match input {
        Input::Source(root) => root.join(LISTING_FILE),
        Input::Archive { listing, .. } => listing.to_path_buf(),
    };
    check_listing(&listing, &mut findings, options, report);
    let value = render_json(&findings, options, report);
    Outcome {
        admitted: (report.errors() == 0).then(|| Admitted {
            archive: findings.archive,
            listing: findings.listing_bytes,
            report: value.clone(),
            source_map: findings.source_map,
        }),
        report: value,
    }
}

fn rebuild(root: &Path, options: &Options<'_>, report: &mut Report) -> Option<Findings> {
    let built = build::build(
        root,
        &build::Options {
            typecheck: false,
            source_map: options.source_map,
        },
        report,
    )?;
    let package = match read_package(&built.archive) {
        Ok(package) => package,
        Err(error) => {
            report.push(Diagnostic::error(
                format!("package.{}", error.as_str()),
                "the rebuilt package is refused by the host's reader",
            ));
            return None;
        }
    };
    let mut findings = Findings {
        package,
        archive: built.archive,
        listing_bytes: None,
        listing: None,
        preview: None,
        reproducible: None,
        same_archive: None,
        source_map: built.source_map,
        previous: None,
    };
    if let Some(submitted) = options.package {
        compare_submitted(submitted, &mut findings, report);
    }
    Some(findings)
}

fn archive(path: &Path, _listing: &Path, report: &mut Report) -> Option<Findings> {
    let package = read_submitted(path, report)?;
    report.push(
        Diagnostic::warning(
            "admission.not_rebuilt",
            "without the sources, view.json cannot be recompiled; the marketplace rebuilds every submission from its sources",
        )
        .in_file(path.display().to_string())
        .help("run `overcrow-widget admit <dir>` on the widget's source directory"),
    );
    Some(Findings {
        archive: package.bytes().to_vec(),
        package,
        listing_bytes: None,
        listing: None,
        preview: None,
        reproducible: None,
        same_archive: None,
        source_map: None,
        previous: None,
    })
}

/// A report for a submission refused before its identity was known: a
/// source ZIP refused by `sourcetree`, or sources that do not build.
pub fn refused_before_identity(report: &Report, options: &Options<'_>) -> Value {
    json!({
        "formatVersion": REPORT_FORMAT,
        "admitted": false,
        "publisher": options.publisher.as_str(),
        "listingPolicy": options.listing.as_str(),
        "id": null,
        "version": null,
        "sources": options.sources,
        "permissions": null,
        "diagnostics": diagnostics_json(report),
    })
}

fn diagnostics_json(report: &Report) -> Vec<Value> {
    report
        .diagnostics
        .iter()
        .map(|diagnostic| serde_json::from_str(&diagnostic.to_json()).unwrap_or(Value::Null))
        .collect()
}

/// Reads and validates a submitted archive with the host's reader.
fn read_submitted(path: &Path, report: &mut Report) -> Option<Package> {
    let shown = path.display().to_string();
    let bytes = match read_bounded(path, MAX_PACKAGE_BYTES.value) {
        Ok(Some(bytes)) => bytes,
        Ok(None) => {
            report.push(
                Diagnostic::error(
                    "package.archive_size",
                    "the submitted file is larger than a package can be",
                )
                .in_file(shown),
            );
            return None;
        }
        Err(_) => {
            report.push(
                Diagnostic::error(
                    "admission.submitted_package",
                    "cannot read the submitted package",
                )
                .in_file(shown),
            );
            return None;
        }
    };
    match read_package(&bytes) {
        Ok(package) => Some(package),
        Err(error) => {
            report.push(
                Diagnostic::error(
                    format!("package.{}", error.as_str()),
                    "the host would refuse the submitted package",
                )
                .in_file(shown),
            );
            None
        }
    }
}

/// Requires the submitted archive's `view.json` to be the compiled one.
/// Other differences (another CLI version bundled `logic.js`) are shown;
/// the catalog always ships the rebuild from the reviewed sources.
fn compare_submitted(path: &Path, findings: &mut Findings, report: &mut Report) {
    let shown = path.display().to_string();
    let Some(submitted) = read_submitted(path, report) else {
        return;
    };
    let reproducible = submitted.file("view.json") == findings.package.file("view.json");
    findings.reproducible = Some(reproducible);
    findings.same_archive = Some(submitted.digest == findings.package.digest);
    if !reproducible {
        report.push(
            Diagnostic::error(
                "admission.view_not_reproducible",
                "the submitted view.json is not what view.ocml compiles to",
            )
            .in_file("view.ocml")
            .help("rebuild the package from these sources with `overcrow-widget package`"),
        );
    } else if submitted.digest != findings.package.digest {
        report.push(
            Diagnostic::warning(
                "admission.package_rebuilt",
                "the submitted archive differs from the rebuild; the catalog ships the rebuild",
            )
            .in_file(shown)
            .help("package with the same overcrow-widget version to get identical bytes"),
        );
    }
}

/// An ID under an example handle (`nova`, `example`, `yourhandle`,
/// `yourname`): `<example>.<name>`, or a domain form whose second label is
/// one (`com.example.clock`, `gg.nova.lol-timers`). Copied from the
/// documentation or left by `init`, and owned by nobody.
pub fn is_example_id(id: &str) -> bool {
    let segments: Vec<&str> = id.split('.').collect();
    EXAMPLE_HANDLES.contains(&segments[0])
        || (segments.len() >= 3 && EXAMPLE_HANDLES.contains(&segments[1]))
}

fn check_identity(manifest: &Manifest, publisher: &Publisher, report: &mut Report) {
    let id = &manifest.id;
    let refuse = |code: &str, message: String| {
        Diagnostic::error(code, message)
            .in_file("manifest.json")
            .help(ID_FORMS)
    };
    let reserved = || {
        refuse(
            "admission.reserved_id",
            "com.playervox.* IDs are reserved for widgets published by PlayerVox".into(),
        )
    };
    match publisher {
        Publisher::Key { widget_id, .. } => {
            if id != widget_id {
                report.push(refuse(
                    "admission.id_not_owned",
                    format!(
                        "the publish key is for {}, not for `{id}`",
                        sanitize::line(widget_id)
                    ),
                ));
            }
        }
        // PlayerVox admits the widgets of this repository, its own and the
        // ones already reviewed and merged there: no ownership check.
        _ if publisher.is_playervox() => {}
        Publisher::Unknown if manifest.has_reserved_id() => report.push(reserved()),
        Publisher::Unknown if is_example_id(id) => report.push(refuse(
            "admission.placeholder_id",
            format!("`{id}` is an example ID: nobody can publish it"),
        )),
        // `<handle>.<name>` under a handle nobody can register.
        Publisher::Unknown => {
            if let Some((handle, _)) = id.split_once('.').filter(|(_, name)| !name.contains('.')) {
                match validate_handle(handle) {
                    Ok(()) => {}
                    Err(HandleError::Reserved) => report.push(refuse(
                        "admission.reserved_id",
                        format!("`{id}` uses a reserved publisher handle"),
                    )),
                    Err(_) => report.push(refuse(
                        "admission.id_not_owned",
                        format!("no publisher can own `{id}`: `{handle}` cannot be a handle"),
                    )),
                }
            }
        }
        Publisher::Handle { handle, domains } => match id_owner(id, handle, domains) {
            Ok(_) => {}
            Err(OwnershipError::Reserved) => report.push(reserved()),
            Err(_) => report.push(refuse(
                "admission.id_not_owned",
                format!("`{id}` is not an ID of the publisher {handle}"),
            )),
        },
    }
}

/// Reads the previous version's manifest and compares it with `current`.
fn compare_previous(
    path: &Path,
    current: &Manifest,
    report: &mut Report,
) -> Option<(Manifest, permissions::Comparison)> {
    let shown = path.display().to_string();
    let previous = match previous_manifest(path) {
        Ok(previous) => previous,
        Err(reason) => {
            report.push(
                Diagnostic::error(
                    "admission.previous",
                    format!("the previous version cannot be read: {reason}"),
                )
                .in_file(shown),
            );
            return None;
        }
    };
    if previous.id != current.id {
        report.push(
            Diagnostic::error(
                "admission.previous_mismatch",
                format!(
                    "the previous version is another widget: {}",
                    sanitize::line(&previous.id)
                ),
            )
            .in_file(shown),
        );
        return None;
    }
    if current.version <= previous.version {
        report.push(
            Diagnostic::error(
                "admission.version_not_newer",
                format!(
                    "the version must be above the previous one, {}",
                    previous.version
                ),
            )
            .in_file("manifest.json")
            .help("raise `version` in manifest.json"),
        );
    }
    let comparison = permissions::compare(&previous, current);
    Some((previous, comparison))
}

/// The manifest of a previous version: a `manifest.json`, a package, or
/// sources (a folder or a ZIP).
fn previous_manifest(path: &Path) -> Result<Manifest, String> {
    let invalid = |error: overcrow_widget_schema::manifest::ManifestError| {
        format!("its manifest is refused ({})", error.as_str())
    };
    if let Some(input) = sourcetree::Input::of(path) {
        let mut report = Report::default();
        let tree = sourcetree::read(&input, &mut report)
            .ok_or_else(|| "the sources are refused".to_owned())?;
        let bytes = tree
            .files
            .get("manifest.json")
            .ok_or_else(|| "no manifest.json".to_owned())?;
        return validate_manifest(bytes).map_err(invalid);
    }
    let package = path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("ocpkg"));
    let limit = if package {
        MAX_PACKAGE_BYTES.value
    } else {
        MAX_MANIFEST_BYTES.value
    };
    let bytes = read_bounded(path, limit)
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "the file is too large".to_owned())?;
    if package {
        read_package(&bytes)
            .map(|package| package.manifest)
            .map_err(|error| format!("the package is refused ({})", error.as_str()))
    } else {
        validate_manifest(&bytes).map_err(invalid)
    }
}

/// `listing.json`: the Listing fields of the catalog, plus an optional
/// `preview` naming a packaged PNG under `assets/`. Under
/// [`ListingPolicy::Optional`], an absent listing is fine, and a listing
/// with a problem is left out with warnings.
fn check_listing(path: &Path, findings: &mut Findings, options: &Options<'_>, report: &mut Report) {
    let optional = options.listing == ListingPolicy::Optional;
    let problem = |code: &str, message: String| {
        let diagnostic = if optional {
            Diagnostic::warning(code, message)
        } else {
            Diagnostic::error(code, message)
        };
        diagnostic.in_file(LISTING_FILE)
    };
    let mut problems = Vec::new();
    let checked = read_listing(
        path,
        findings,
        &options.publisher,
        optional,
        &mut problems,
        &problem,
    );
    let left_out = optional && !problems.is_empty();
    for diagnostic in problems {
        report.push(diagnostic);
    }
    if let Some((bytes, listing)) = checked.filter(|_| !left_out) {
        findings.listing_bytes = Some(bytes);
        findings.listing = Some(listing);
    } else {
        findings.preview = None;
    }
}

/// Reads and checks the listing; its problems go to `problems`. Returns
/// its bytes and value when it could be read as a Listing.
fn read_listing(
    path: &Path,
    findings: &mut Findings,
    publisher: &Publisher,
    optional: bool,
    problems: &mut Vec<Diagnostic>,
    problem: &dyn Fn(&str, String) -> Diagnostic,
) -> Option<(Vec<u8>, Value)> {
    let bytes = match read_bounded(path, MAX_LISTING_SOURCE_BYTES) {
        Ok(Some(bytes)) => bytes,
        Ok(None) => {
            problems.push(problem(
                "admission.listing",
                "listing.json is too large".into(),
            ));
            return None;
        }
        Err(error) if optional && error.kind() == std::io::ErrorKind::NotFound => return None,
        Err(_) if optional => {
            problems.push(problem(
                "admission.listing",
                "cannot read listing.json".into(),
            ));
            return None;
        }
        Err(_) => {
            problems.push(
                problem(
                    "admission.listing_missing",
                    "a submission needs listing.json next to manifest.json".into(),
                )
                .help("see https://overcrow.playervox.com/docs/en/publishing/#the-listing"),
            );
            return None;
        }
    };
    let Some(Value::Object(mut object)) = parse_strict(&bytes, MAX_LISTING_SOURCE_BYTES) else {
        problems.push(problem(
            "admission.listing",
            "listing.json is not one strict JSON object".into(),
        ));
        return None;
    };
    let preview = object.remove("preview");
    let listing = Value::Object(object);
    if validate_listing(&listing).is_err() {
        problems.push(
            problem("admission.listing", "listing.json is refused by the catalog's Listing rules".into())
                .help("author, spdxLicense, an https sourceUrl, defaultLocale and plain-text localizations; see https://overcrow.playervox.com/docs/en/publishing/#the-listing"),
        );
        return None;
    }
    match preview {
        None => {}
        Some(Value::String(path)) => {
            if let Some(diagnostic) = check_preview(&path, findings) {
                problems.push(problem(&diagnostic.0, diagnostic.1));
            }
        }
        Some(_) => problems.push(problem(
            "admission.preview",
            "`preview` must name a PNG under assets/".into(),
        )),
    }
    let license = listing["spdxLicense"].as_str().unwrap_or_default();
    if publisher.is_playervox() && license != PLAYERVOX_LICENSE {
        problems.push(problem(
            "admission.license",
            "PlayerVox widgets are published under MIT".into(),
        ));
    }
    Some((bytes, listing))
}

/// Keeps the preview, or says why it is refused (code, message).
fn check_preview(path: &str, findings: &mut Findings) -> Option<(String, String)> {
    let valid = path.starts_with("assets/")
        && path.ends_with(".png")
        && findings
            .package
            .file(path)
            .is_some_and(|bytes| bytes.len() as u64 <= MAX_PREVIEW_BYTES.value);
    if valid {
        findings.preview = Some(path.to_owned());
        None
    } else {
        Some((
            "admission.preview".to_owned(),
            format!(
                "`preview` must name a packaged PNG under assets/ of at most {} bytes",
                MAX_PREVIEW_BYTES.value
            ),
        ))
    }
}

/// What a maintainer reviews, in order: each item is a fact about the
/// requested authority, not a verdict.
#[cfg(test)]
fn review(manifest: &Manifest) -> Vec<Value> {
    review_against(manifest, None)
}

/// The review list; with the previous version, each integrated service also
/// gives the events and local data that version declared, which change no
/// permission key and are only seen here.
fn review_against(manifest: &Manifest, previous: Option<&Manifest>) -> Vec<Value> {
    let permissions = &manifest.permissions;
    let mut items = Vec::new();
    let rules = manifest.value["permissions"]["network"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    // Each account first: what reaches the user's account elsewhere.
    for (account, declared) in manifest.accounts.iter().zip(
        manifest.value["permissions"]["accounts"]
            .as_array()
            .into_iter()
            .flatten(),
    ) {
        let routes: Vec<&Value> = rules
            .iter()
            .filter(|rule| rule["account"].as_str() == Some(account.id.as_str()))
            .collect();
        let writes = account.has_write_scope() || routes.iter().any(|rule| rule["method"] != "GET");
        let routes: Vec<String> = routes
            .iter()
            .map(|rule| {
                format!(
                    "{} {}{}",
                    rule["method"].as_str().unwrap_or_default(),
                    rule["origin"].as_str().unwrap_or_default(),
                    rule["path"].as_str().unwrap_or_default()
                )
            })
            .collect();
        // An integrated service: PlayerVox's definition, the scopes the
        // widget asks for and its routes; nothing for the reviewer to check
        // about origins or sending.
        if let Some(service) = account.service {
            let before = previous.and_then(|previous| {
                previous
                    .accounts
                    .iter()
                    .find(|other| other.id == account.id && other.service.is_some())
            });
            let scopes: Vec<Value> = account
                .oauth
                .iter()
                .flat_map(|oauth| &oauth.scopes)
                .map(|scope| {
                    let label = service.scope(&scope.name).map(|offered| offered.label);
                    json!({
                        "name": scope.name,
                        "access": match scope.access {
                            ScopeAccess::Read => "read",
                            ScopeAccess::Write => "write",
                        },
                        "label": label.map(|label| json!({"en": label.en, "fr": label.fr})),
                    })
                })
                .collect();
            items.push(json!({
                "kind": "account",
                "id": account.id,
                "service": service.id,
                "name": account.name,
                "mode": match account.mode {
                    AccountMode::Key => "key",
                    AccountMode::OAuth => "oauth",
                },
                "required": account.required,
                "origins": service.secret_origins,
                "imageOrigins": service.origins,
                "send": Value::Null,
                "key": Value::Null,
                "oauth": Value::Null,
                "refusedStatus": account.refused_status,
                "scopes": scopes,
                "writes": writes,
                "routes": routes,
                "events": events_of(account),
                "local": local_of(account),
                "previousEvents": before.map(events_of),
                "previousLocal": before.map(local_of),
            }));
            continue;
        }
        items.push(json!({
            "kind": "account",
            "id": account.id,
            "service": Value::Null,
            "scopes": Value::Null,
            "imageOrigins": Value::Null,
            "name": account.name,
            "mode": declared["mode"],
            "required": account.required,
            "origins": account.origins,
            "send": declared.get("send"),
            "key": declared.get("key"),
            "oauth": declared.get("oauth"),
            "refusedStatus": account.refused_status,
            "writes": writes,
            "routes": routes,
            "events": Value::Null,
            "local": Value::Null,
            "previousEvents": Value::Null,
            "previousLocal": Value::Null,
        }));
    }
    for name in &permissions.capabilities {
        let capability = capability_named(name);
        items.push(json!({
            "kind": "capability",
            "name": name,
            "sensitive": capability.is_some_and(|capability| capability.sensitive),
            "account": capability.and_then(|capability| capability.account),
        }));
    }
    if let Some(rules) = manifest.value["permissions"]["network"].as_array() {
        for rule in rules {
            let mut item = json!({
                "kind": "network",
                "method": rule["method"],
                "origin": rule["origin"],
                "path": rule["path"],
                "pathParams": rule.get("pathParams"),
                "queryParams": rule.get("queryParams"),
                "maxResponseBytes": rule
                    .get("maxResponseBytes")
                    .cloned()
                    .unwrap_or(json!(MAX_HTTP_RESPONSE_BYTES.value)),
                "account": rule.get("account"),
            });
            // Absent when false, as older reports had it.
            if hints::secret_hint(rule) {
                item["secretHint"] = json!(true);
            }
            items.push(item);
        }
    }
    for link in &permissions.links {
        items.push(json!({
            "kind": "link",
            "origin": link.origin,
            "pathPrefix": link.path_prefix,
        }));
    }
    if permissions.clipboard_write {
        items.push(json!({"kind": "clipboardWrite"}));
    }
    if permissions.storage {
        items.push(json!({
            "kind": "storage",
            "processLifetime": permissions.has_sensitive_capability(),
        }));
    }
    for event in &permissions.game_events {
        items.push(json!({"kind": "gameEvent", "name": event}));
    }
    // Not a permission: where and when the widget is drawn over the game.
    if let Some(on_demand) = &manifest.on_demand {
        items.push(json!({
            "kind": "onDemand",
            "during": on_demand.during,
            "side": on_demand.side.as_str(),
            "margin": on_demand.margin,
            "height": on_demand.height,
        }));
    }
    items
}

/// The event types an account subscribes to, in the manifest's order.
fn events_of(account: &Account) -> Vec<&'static str> {
    account.events.iter().map(|event| event.kind).collect()
}

/// The kinds of data the host reads on the PC for an account.
fn local_of(account: &Account) -> Vec<&'static str> {
    account.local.iter().map(|data| data.kind).collect()
}

/// `permissions`: the stable keys and, with a previous version, the
/// comparison and the review type.
fn permissions_json(findings: &Findings) -> Value {
    let keys: Vec<String> = permissions::keys(&findings.package.manifest)
        .into_keys()
        .collect();
    match &findings.previous {
        Some((previous, comparison)) => {
            let mut value = comparison.to_json();
            value["keys"] = json!(keys);
            value["previous"] = json!({"id": previous.id, "version": previous.version.to_string()});
            value
        }
        None => json!({
            "keys": keys,
            "previous": null,
            "added": null,
            "removed": null,
            "changed": null,
            "reviewType": null,
        }),
    }
}

fn render_json(findings: &Findings, options: &Options<'_>, report: &Report) -> Value {
    let publisher = &options.publisher;
    let manifest = &findings.package.manifest;
    let files: BTreeMap<&str, Value> = findings
        .package
        .paths()
        .map(|path| {
            let bytes = findings.package.file(path).unwrap_or_default();
            (
                path,
                json!({"bytes": bytes.len(), "sha256": hex(&sha256(bytes))}),
            )
        })
        .collect();
    let listing = findings.listing_bytes.as_ref().map(|bytes| {
        json!({
            "bytes": bytes.len(),
            "sha256": hex(&sha256(bytes)),
            "spdxLicense": findings.listing.as_ref().map(|listing| listing["spdxLicense"].clone()),
            "preview": findings.preview,
        })
    });
    let diagnostics = diagnostics_json(report);
    json!({
        "formatVersion": REPORT_FORMAT,
        "admitted": report.errors() == 0,
        "publisher": publisher.as_str(),
        "listingPolicy": options.listing.as_str(),
        "id": manifest.id,
        "version": manifest.version.to_string(),
        "reservedId": manifest.has_reserved_id(),
        "package": {
            "bytes": findings.archive.len(),
            "sha256": hex(&findings.package.digest),
            "files": files,
        },
        "reproducible": {
            "viewJson": findings.reproducible,
            "archive": findings.same_archive,
        },
        "listing": listing,
        "sources": options.sources,
        "review": review_against(manifest, findings.previous.as_ref().map(|(previous, _)| previous)),
        "permissions": permissions_json(findings),
        "diagnostics": diagnostics,
    })
}

/// The human report: identity, reproducibility, then the review list. Every
/// text that comes from the package or the listing is sanitized.
pub fn render_human(report: &Value) -> String {
    let text = |value: &Value| match value {
        Value::String(text) => sanitize::line(text),
        Value::Null => "-".to_owned(),
        other => sanitize::line(&other.to_string()),
    };
    if report["id"].is_null() {
        return "\nadmission: refused before the package could be built\n".to_owned();
    }
    let mut out = format!(
        "{} {} ({})\n",
        text(&report["id"]),
        text(&report["version"]),
        text(&report["publisher"])
    );
    out.push_str(&format!(
        "package   {} bytes, sha256 {}\n",
        report["package"]["bytes"],
        text(&report["package"]["sha256"])
    ));
    let reproducible = match report["reproducible"]["viewJson"].as_bool() {
        Some(true) => "view.json reproduced from view.ocml",
        Some(false) => "view.json NOT reproduced from view.ocml",
        None => "rebuilt from view.ocml (no submitted archive to compare)",
    };
    out.push_str(&format!("view      {reproducible}\n"));
    if !report["listing"].is_null() {
        out.push_str(&format!(
            "license   {}\n",
            text(&report["listing"]["spdxLicense"])
        ));
        if let Some(preview) = report["listing"]["preview"].as_str() {
            out.push_str(&format!("preview   {}\n", sanitize::line(preview)));
        }
    }
    if let Some(sources) = report["sources"].as_object() {
        let within = sources["prefix"]
            .as_str()
            .map(|prefix| format!(" (in {}/)", sanitize::line(prefix)))
            .unwrap_or_default();
        out.push_str(&format!(
            "sources   {}{within}, {} files, {} bytes, sha256 {}\n",
            text(&sources["kind"]),
            sources["files"],
            sources["bytes"],
            text(&sources["sha256"])
        ));
        let ignored: Vec<String> = sources["ignored"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|item| text(&item["path"]))
            .collect();
        if !ignored.is_empty() {
            out.push_str(&format!("left out  {}\n", ignored.join(", ")));
        }
    }
    out.push_str("\nReview (authority the widget requests)\n");
    let items = report["review"].as_array().cloned().unwrap_or_default();
    if items.is_empty() {
        out.push_str(
            "  nothing: no account, capability, network, clipboard, storage or game event\n",
        );
    }
    for item in items {
        let line = match item["kind"].as_str() {
            Some("capability") => {
                let mut notes = Vec::new();
                if item["sensitive"] == true {
                    notes.push("SENSITIVE: no network or clipboard allowed".to_owned());
                }
                if let Some(account) = item["account"].as_str() {
                    notes.push(format!("needs a {account} account"));
                }
                format!(
                    "capability      {}{}",
                    text(&item["name"]),
                    if notes.is_empty() {
                        String::new()
                    } else {
                        format!(" [{}]", notes.join(", "))
                    }
                )
            }
            Some("account") if item["service"].is_string() => {
                let origins: Vec<String> = item["origins"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(&text)
                    .collect();
                let scopes: Vec<String> = item["scopes"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|scope| format!("{} ({})", text(&scope["name"]), text(&scope["access"])))
                    .collect();
                let names = |field: &str| -> Vec<String> {
                    item[field]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .map(&text)
                        .collect()
                };
                let (events, local) = (names("events"), names("local"));
                let mut uses = Vec::new();
                if !events.is_empty() {
                    uses.push(format!("events {}", events.join(", ")));
                }
                if !local.is_empty() {
                    uses.push(format!("data read on this PC {}", local.join(", ")));
                }
                format!(
                    "account         {} ({}), integrated service, sent only to {}{CONTINUED}{}{}{}",
                    text(&item["name"]),
                    text(&item["service"]),
                    origins.join(", "),
                    if scopes.is_empty() {
                        "no scope".to_owned()
                    } else {
                        format!("scopes {}", scopes.join(", "))
                    },
                    if uses.is_empty() {
                        String::new()
                    } else {
                        format!("{CONTINUED}{}", uses.join("; "))
                    },
                    required_text(&item["required"])
                )
            }
            Some("account") => {
                let origins: Vec<String> = item["origins"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(&text)
                    .collect();
                let mode = if item["mode"] == "oauth" {
                    "OAuth sign-in"
                } else {
                    "personal key"
                };
                let detail = if item["mode"] == "oauth" {
                    let oauth = &item["oauth"];
                    let scopes: Vec<String> = oauth["scopes"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .map(|scope| {
                            format!("{} ({})", text(&scope["name"]), text(&scope["access"]))
                        })
                        .collect();
                    let page = if oauth["flow"] == "device" {
                        &oauth["verify"]
                    } else {
                        &oauth["authorize"]
                    };
                    format!(
                        "OAuth client {} ({}), sign-in page {}, scopes {}",
                        text(&oauth["clientId"]),
                        text(&oauth["flow"]),
                        text(page),
                        scopes.join(", ")
                    )
                } else {
                    let send = &item["send"];
                    let carrier = match send["header"].as_str() {
                        Some(_) => format!("header {}", text(&send["header"])),
                        None => format!("query parameter {}", text(&send["query"])),
                    };
                    format!(
                        "key of {}, in {carrier}, from {}",
                        key_format_text(&item["key"]["format"]),
                        text(&item["key"]["page"])
                    )
                };
                format!(
                    "account         {} ({}), {mode}, sent only to {}{}{CONTINUED}{detail}{}",
                    text(&item["name"]),
                    text(&item["id"]),
                    origins.join(", "),
                    if item["writes"] == true {
                        " [CAN CHANGE THE ACCOUNT]"
                    } else {
                        ""
                    },
                    required_text(&item["required"])
                )
            }
            Some("network") => format!(
                "network         {} {}{}, responses up to {} bytes{}{}{}",
                text(&item["method"]),
                text(&item["origin"]),
                text(&item["path"]),
                text(&item["maxResponseBytes"]),
                item["account"]
                    .as_str()
                    .map(|account| format!(", with account {}", sanitize::line(account)))
                    .unwrap_or_default(),
                if item["secretHint"] == true {
                    " [MAY RETURN SECRETS]"
                } else {
                    ""
                },
                parameters_text(&item)
            ),
            Some("link") => format!(
                "link            {}{}, opened in the browser on a click",
                text(&item["origin"]),
                text(&item["pathPrefix"])
            ),
            Some("clipboardWrite") => "clipboardWrite  text on a user gesture".to_owned(),
            Some("storage") => {
                if item["processLifetime"] == true {
                    "storage         process lifetime only (sensitive capability)".to_owned()
                } else {
                    "storage         host-managed, partitioned by widget".to_owned()
                }
            }
            Some("gameEvent") => format!("gameEvent       {}", text(&item["name"])),
            Some("onDemand") => format!(
                "onDemand        drawn only during {}, {} the cards ({} from them, {} high)",
                text(&item["during"]),
                text(&item["side"]),
                text(&item["margin"]),
                text(&item["height"])
            ),
            // A kind this CLI does not know stays visible.
            _ => format!("other           {}", text(&item["kind"])),
        };
        out.push_str(&format!("  {line}\n"));
    }
    let permissions = &report["permissions"];
    if !permissions["previous"].is_null() {
        out.push_str(&format!(
            "\nPermissions compared with {}\n",
            text(&permissions["previous"]["version"])
        ));
        let mut changes = 0;
        for (field, label) in [
            ("added", "new"),
            ("changed", "widened"),
            ("removed", "removed"),
        ] {
            for key in permissions[field].as_array().into_iter().flatten() {
                changes += 1;
                out.push_str(&format!("  {label:<9} {}\n", text(key)));
            }
        }
        if changes == 0 {
            out.push_str("  no change\n");
        }
        out.push_str(&format!(
            "  review    {}\n",
            text(&permissions["reviewType"])
        ));
    }
    out.push_str(&format!(
        "\n{}\n",
        if report["admitted"] == true {
            "admission: passed (publication still needs a maintainer's review)"
        } else {
            "admission: refused"
        }
    ));
    out
}

/// The indentation of a review item's further lines.
const CONTINUED: &str = "\n                    ";

/// `required` of an account, as its own line.
fn required_text(required: &Value) -> String {
    let text = if *required == false {
        "optional: the widget works without it"
    } else {
        "required: the content stays covered until it is connected"
    };
    format!("{CONTINUED}{text}")
}

/// A key format of the report: `32 hex characters`, `16 to 64 printable
/// characters`.
fn key_format_text(format: &Value) -> String {
    let (min, max) = (
        sanitize::line(&format["minLength"].to_string()),
        sanitize::line(&format["maxLength"].to_string()),
    );
    let charset = match format["charset"].as_str() {
        Some("alnum") => "letter and digit".to_owned(),
        Some(charset) => sanitize::line(charset),
        None => "-".to_owned(),
    };
    if min == max {
        format!("{min} {charset} characters")
    } else {
        format!("{min} to {max} {charset} characters")
    }
}

/// One line per parameter of a network item: where it is (`path`, `query`),
/// its name, its constraint and, in the query, whether it is required.
fn parameters_text(item: &Value) -> String {
    let mut out = String::new();
    for (field, place) in [("pathParams", "path "), ("queryParams", "query")] {
        for (name, constraint) in item[field].as_object().into_iter().flatten() {
            let required = if place == "query" {
                if constraint["required"] == true {
                    ", required"
                } else {
                    ", optional"
                }
            } else {
                ""
            };
            out.push_str(&format!(
                "{CONTINUED}{place}  {}: {}{required}",
                sanitize::line(name),
                constraint_text(constraint)
            ));
        }
    }
    out
}

fn constraint_text(constraint: &Value) -> String {
    let number = |name: &str| sanitize::line(&constraint[name].to_string());
    let list = |name: &str, prefix: &str| -> Vec<String> {
        constraint[name]
            .as_array()
            .into_iter()
            .flatten()
            .map(|value| {
                format!(
                    "{prefix}{}",
                    sanitize::line(value.as_str().unwrap_or_default())
                )
            })
            .collect()
    };
    match constraint["type"].as_str() {
        Some("enum") => format!("one of {}", list("values", "").join(", ")),
        Some("slug") => format!("a slug of at most {} bytes", number("maxLength")),
        Some("string") => format!("text of at most {} bytes", number("maxLength")),
        Some("integer") => format!("an integer from {} to {}", number("min"), number("max")),
        Some("file") => format!(
            "a file name of at most {} bytes ending in {}",
            number("maxLength"),
            list("extensions", ".").join(" or ")
        ),
        // A type this CLI does not know stays visible.
        _ => format!("type {}", sanitize::line(&constraint["type"].to_string())),
    }
}

/// Writes an admission bundle into `out`, which must not exist or be empty:
/// `package.ocpkg`, `listing.json` (when there is one) and `report.json`.
pub fn write_bundle(out: &Path, admitted: &Admitted) -> std::io::Result<PathBuf> {
    if out.exists() && fs::read_dir(out)?.next().is_some() {
        return Err(std::io::Error::other("the output directory is not empty"));
    }
    fs::create_dir_all(out)?;
    fs::write(out.join("package.ocpkg"), &admitted.archive)?;
    if let Some(listing) = &admitted.listing {
        fs::write(out.join(LISTING_FILE), listing)?;
    }
    let mut report = serde_json::to_vec_pretty(&admitted.report).map_err(std::io::Error::other)?;
    report.push(b'\n');
    fs::write(out.join("report.json"), report)?;
    Ok(out.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Admits a fresh counter project whose manifest ID is `id`.
    fn admit_as(id: &str, publisher: Publisher) -> Vec<String> {
        let temporary = tempfile::tempdir().expect("temporary directory");
        let root = temporary.path().join("widget");
        crate::init::init(
            &root,
            &crate::init::Options {
                template: "counter",
                id: Some("raidforge.counter"),
                name: None,
            },
        )
        .expect("project");
        // `init` refuses reserved IDs: set the one under test afterwards.
        let path = root.join("manifest.json");
        let mut manifest: Value =
            serde_json::from_slice(&fs::read(&path).expect("manifest")).expect("JSON");
        manifest["id"] = json!(id);
        fs::write(&path, manifest.to_string()).expect("manifest");
        let options = Options {
            publisher,
            listing: ListingPolicy::Optional,
            package: None,
            previous: None,
            source_map: false,
            sources: None,
        };
        let mut report = Report::default();
        admit(&Input::Source(&root), &options, &mut report);
        report
            .diagnostics
            .iter()
            .filter(|diagnostic| diagnostic.severity == crate::diag::Severity::Error)
            .map(|diagnostic| diagnostic.code.clone())
            .collect()
    }

    fn key(handle: &str, widget_id: &str) -> Publisher {
        Publisher::Key {
            handle: handle.to_owned(),
            widget_id: widget_id.to_owned(),
        }
    }

    #[test]
    fn a_key_publisher_owns_exactly_its_widget() {
        // A domain form: no domain is known locally, the key vouches for it.
        assert!(
            admit_as(
                "gg.raidforge.timers",
                key("raidforge", "gg.raidforge.timers")
            )
            .is_empty()
        );
        assert_eq!(
            admit_as(
                "gg.raidforge.other",
                key("raidforge", "gg.raidforge.timers")
            ),
            ["admission.id_not_owned"]
        );
        // The same ID with a handle and no domain is not owned.
        assert_eq!(
            admit_as(
                "gg.raidforge.timers",
                Publisher::Handle {
                    handle: "raidforge".into(),
                    domains: Vec::new()
                }
            ),
            ["admission.id_not_owned"]
        );
        // PlayerVox's key admits only its own widget too.
        assert_eq!(
            admit_as(
                "com.playervox.clock",
                key("playervox", "com.playervox.timer")
            ),
            ["admission.id_not_owned"]
        );
        assert_eq!(
            key("raidforge", "gg.raidforge.timers").as_str(),
            "raidforge"
        );
    }

    fn manifest(permissions: Value) -> Manifest {
        let value = json!({
            "schemaVersion": 1,
            "apiVersion": 1,
            "id": "nova.quest-log",
            "version": "1.0.0",
            "name": {"en": "Quest log", "fr": "Journal de quêtes"},
            "sizing": {
                "fit": "none",
                "preferred": {"width": 300, "height": 170},
                "min": {"width": 300, "height": 170},
                "max": {"width": 300, "height": 170}
            },
            "permissions": permissions,
        });
        validate_manifest(value.to_string().as_bytes()).expect("valid test manifest")
    }

    fn quests(write_scope: bool, post: bool) -> Manifest {
        let access = if write_scope { "write" } else { "read" };
        let mut network = vec![
            json!({"origin": "https://api.quests.example", "method": "GET", "path": "/v1/me/quests", "account": "quests"}),
            json!({"origin": "https://img.quests.example", "method": "GET", "path": "/icons/{file}",
                   "pathParams": {"file": {"type": "slug", "maxLength": 64}}}),
        ];
        if post {
            network.push(
                json!({"origin": "https://api.quests.example", "method": "POST",
                                "path": "/v1/me/track", "account": "quests"}),
            );
        }
        manifest(json!({
            "accounts": [{
                "id": "quests",
                "name": "Quest Log",
                "mode": "oauth",
                "origins": ["https://api.quests.example", "https://img.quests.example", "https://quests.example"],
                "oauth": {
                    "clientId": "nova-overcrow-widget",
                    "flow": "loopback",
                    "authorize": "https://quests.example/oauth/authorize",
                    "token": "https://quests.example/oauth/token",
                    "scopes": [{"name": "quests:read", "access": access}]
                }
            }],
            "network": network,
        }))
    }

    #[test]
    fn the_review_shows_the_account_first_with_its_routes() {
        let items = review(&quests(false, false));
        let account = &items[0];
        assert_eq!(account["kind"], "account");
        assert_eq!(account["id"], "quests");
        assert_eq!(account["name"], "Quest Log");
        assert_eq!(account["mode"], "oauth");
        assert_eq!(account["required"], true);
        assert_eq!(account["refusedStatus"], json!([401]));
        assert_eq!(account["send"], Value::Null);
        assert_eq!(account["key"], Value::Null);
        assert_eq!(account["oauth"]["clientId"], "nova-overcrow-widget");
        assert_eq!(account["oauth"]["scopes"][0]["access"], "read");
        assert_eq!(account["writes"], false);
        assert_eq!(
            account["routes"],
            json!(["GET https://api.quests.example/v1/me/quests"])
        );
        let network: Vec<&Value> = items
            .iter()
            .filter(|item| item["kind"] == "network")
            .collect();
        assert_eq!(network[0]["account"], "quests");
        assert_eq!(network[1]["account"], Value::Null);
    }

    #[test]
    fn a_write_route_or_scope_marks_the_account_as_writing() {
        assert_eq!(review(&quests(true, false))[0]["writes"], true);
        let posting = review(&quests(false, true));
        assert_eq!(posting[0]["writes"], true);
        assert_eq!(
            posting[0]["routes"],
            json!([
                "GET https://api.quests.example/v1/me/quests",
                "POST https://api.quests.example/v1/me/track"
            ])
        );
    }

    #[test]
    fn the_review_shows_where_an_on_demand_widget_is_drawn() {
        let value = json!({
            "schemaVersion": 1,
            "apiVersion": 1,
            "id": "nova.relic-prices",
            "version": "1.0.0",
            "name": {"en": "Relic prices", "fr": "Prix des reliques"},
            "sizing": {
                "fit": "none",
                "preferred": {"width": 964, "height": 28},
                "min": {"width": 160, "height": 24},
                "max": {"width": 1376, "height": 40}
            },
            "permissions": {"gameEvents": ["warframe.relicRewards"]},
            "onDemand": {
                "during": "warframe.relicRewards",
                "frame": {"side": "below", "margin": 8, "height": 28}
            }
        });
        let manifest = validate_manifest(value.to_string().as_bytes()).expect("valid");
        let items = review(&manifest);
        assert_eq!(
            items,
            [
                json!({"kind": "gameEvent", "name": "warframe.relicRewards"}),
                json!({"kind": "onDemand", "during": "warframe.relicRewards",
                       "side": "below", "margin": 8, "height": 28})
            ]
        );
        let report = json!({
            "id": "nova.relic-prices",
            "version": "1.0.0",
            "publisher": "nova",
            "package": {"bytes": 1, "sha256": "00"},
            "reproducible": {"viewJson": true},
            "review": items,
            "permissions": {"previous": null},
        });
        let text = render_human(&report);
        assert!(
            text.contains("onDemand        drawn only during warframe.relicRewards, below the cards (8 from them, 28 high)"),
            "{text}"
        );
    }

    #[test]
    fn the_human_review_shows_accounts_and_names_unknown_kinds() {
        let report = json!({
            "id": "nova.quest-log",
            "version": "1.0.0",
            "publisher": "nova",
            "package": {"bytes": 1, "sha256": "00"},
            "reproducible": {"viewJson": true},
            "review": [
                review(&quests(false, true))[0].clone(),
                {"kind": "network", "method": "GET", "origin": "https://api.quests.example",
                 "path": "/v1/me/quests", "maxResponseBytes": 1024, "account": "quests"},
                {"kind": "futureKind"}
            ],
            "permissions": {"previous": null},
        });
        let text = render_human(&report);
        assert!(
            text.contains("account         Quest Log (quests), OAuth sign-in, sent only to https://api.quests.example, https://img.quests.example, https://quests.example [CAN CHANGE THE ACCOUNT]"),
            "{text}"
        );
        assert!(
            text.contains("/v1/me/quests, responses up to 1024 bytes, with account quests"),
            "{text}"
        );
        assert!(text.contains("other           futureKind"), "{text}");
        // The pages a user is sent to and what is asked for are shown too.
        assert!(
            text.contains("OAuth client nova-overcrow-widget (loopback), sign-in page https://quests.example/oauth/authorize, scopes quests:read (read)"),
            "{text}"
        );
        let key = json!({"kind": "account", "id": "runlog", "name": "Run Log", "mode": "key",
            "origins": ["https://api.runlog.example"], "writes": false, "service": null,
            "send": {"header": "X-Api-Key"},
            "key": {"format": {"charset": "hex", "minLength": 32, "maxLength": 32},
                    "page": "https://runlog.example/settings/api"}});
        let mut report = report;
        report["review"] = json!([key]);
        let text = render_human(&report);
        assert!(
            text.contains("key of 32 hex characters, in header X-Api-Key, from https://runlog.example/settings/api"),
            "{text}"
        );
        report["review"] = json!([review(&live_goals())[0].clone()]);
        let text = render_human(&report);
        assert!(
            text.contains("account         Twitch (twitch), integrated service, sent only to https://api.twitch.tv\n                    scopes channel:read:goals (read)"),
            "{text}"
        );
    }

    fn live_goals() -> Manifest {
        manifest(json!({
            "accounts": [{"service": "twitch", "scopes": ["channel:read:goals"]}],
            "network": [
                {"origin": "https://api.twitch.tv", "method": "GET", "path": "/helix/goals", "account": "twitch"},
                {"origin": "https://static-cdn.jtvnw.net", "method": "GET", "path": "/jtv_user_pictures/{file}",
                 "pathParams": {"file": {"type": "slug", "maxLength": 128}}},
            ],
        }))
    }

    #[test]
    fn the_review_shows_an_integrated_service_with_its_scopes() {
        let items = review(&live_goals());
        let account = &items[0];
        assert_eq!(account["kind"], "account");
        assert_eq!(account["id"], "twitch");
        assert_eq!(account["service"], "twitch");
        assert_eq!(account["name"], "Twitch");
        assert_eq!(account["mode"], "oauth");
        assert_eq!(account["origins"], json!(["https://api.twitch.tv"]));
        assert_eq!(
            account["imageOrigins"],
            json!(["https://static-cdn.jtvnw.net"])
        );
        assert_eq!(account["send"], Value::Null);
        assert_eq!(account["oauth"], Value::Null);
        assert_eq!(account["refusedStatus"], json!([401]));
        assert_eq!(
            account["scopes"],
            json!([{"name": "channel:read:goals", "access": "read",
                    "label": {"en": "your goals", "fr": "vos objectifs"}}])
        );
        assert_eq!(account["writes"], false);
        assert_eq!(
            account["routes"],
            json!(["GET https://api.twitch.tv/helix/goals"])
        );
        // A declared account says it is none.
        let declared = review(&quests(false, false));
        assert_eq!(declared[0]["service"], Value::Null);
        assert_eq!(declared[0]["scopes"], Value::Null);
    }

    fn steam_goals(account: Value) -> Manifest {
        manifest(json!({
            "accounts": [account],
            "network": [{
                "origin": "https://api.steampowered.com", "method": "GET",
                "path": "/ISteamUserStats/GetPlayerAchievements/v1/",
                "queryParams": {
                    "steamid": {"type": "slug", "maxLength": 17, "required": true},
                    "appid": {"type": "slug", "maxLength": 10, "required": true}
                },
                "account": "steam"
            }],
        }))
    }

    #[test]
    fn the_review_shows_an_integrated_services_events_and_local_data() {
        let items = review(&steam_goals(
            json!({"service": "steam", "events": ["stats.saved"], "local": ["achievements"]}),
        ));
        assert_eq!(items[0]["events"], json!(["stats.saved"]));
        assert_eq!(items[0]["local"], json!(["achievements"]));
        // Without a previous version, nothing to compare with.
        assert_eq!(items[0]["previousEvents"], Value::Null);
        assert_eq!(items[0]["previousLocal"], Value::Null);
        let plain = review(&steam_goals(json!({"service": "steam"})));
        assert_eq!(plain[0]["events"], json!([]));
        assert_eq!(plain[0]["local"], json!([]));
    }

    #[test]
    fn the_review_gives_an_accounts_previous_events_and_local_data() {
        let before = steam_goals(json!({"service": "steam", "events": ["stats.saved"]}));
        let after = steam_goals(
            json!({"service": "steam", "events": ["stats.saved"], "local": ["achievements"]}),
        );
        let items = review_against(&after, Some(&before));
        assert_eq!(items[0]["previousEvents"], json!(["stats.saved"]));
        assert_eq!(items[0]["previousLocal"], json!([]));
        // An account the previous version did not have has nothing to compare with.
        let items = review_against(&after, Some(&quests(false, false)));
        assert_eq!(items[0]["previousEvents"], Value::Null);
        assert_eq!(items[0]["previousLocal"], Value::Null);
    }

    #[test]
    fn a_declared_account_has_no_events_or_local_data() {
        let items = review_against(&quests(false, false), Some(&quests(false, false)));
        for field in ["events", "local", "previousEvents", "previousLocal"] {
            assert_eq!(items[0][field], Value::Null, "{field}");
        }
    }

    #[test]
    fn the_human_review_shows_an_accounts_events_and_local_data() {
        let report = json!({
            "id": "nova.steam-goals", "version": "1.1.0", "publisher": "nova",
            "package": {"bytes": 1, "sha256": "00"}, "reproducible": {"viewJson": true},
            "review": [review(&steam_goals(
                json!({"service": "steam", "events": ["stats.saved"], "local": ["achievements"]}),
            ))[0].clone()],
            "permissions": {"previous": null},
        });
        let text = render_human(&report);
        assert!(
            text.contains("events stats.saved; data read on this PC achievements"),
            "{text}"
        );
    }
}
