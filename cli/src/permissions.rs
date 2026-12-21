//! Stable keys of the authority a manifest requests, and what an update
//! adds to it. The keys are shared with the creator space and its MCP
//! server: `network:<METHOD> <origin><path>`, `link:<origin><pathPrefix>`,
//! `storage`, `clipboardWrite`, `capability:<name>`, `gameEvent:<name>` and
//! `account:<id>`.
//!
//! A network key names a route; the rest of its rule (path and query
//! constraints, response bound) is its detail. An update whose route stays
//! but gains a rule detail asks for other authority too: such a key is
//! `changed` (widened), and, like an `added` one, calls for a full review,
//! as the host asks the player again (`Permissions::widens`). An account's
//! detail is its declaration without its `events` and `local` data: any
//! change of it is `changed`, and a route that gains `account` is a changed
//! route. An account that gains events or local data changes no key, yet
//! calls for a full review, and so does a change of `onDemand` (added,
//! removed or changed): it is no permission, but where and when the widget
//! is drawn over the game.

use std::collections::{BTreeMap, BTreeSet};

use overcrow_widget_schema::manifest::Manifest;
use serde_json::{Value, json};

/// The review an update needs (creator portal design, §6.3).
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ReviewType {
    /// A new permission, network route or capability.
    Full,
    /// Nothing more is requested.
    Quick,
}

impl ReviewType {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::Quick => "quick",
        }
    }
}

/// What `current` requests compared with `previous`, keys sorted.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Comparison {
    pub added: Vec<String>,
    pub removed: Vec<String>,
    pub changed: Vec<String>,
    pub review: ReviewType,
}

impl Comparison {
    pub fn to_json(&self) -> Value {
        json!({
            "added": self.added,
            "removed": self.removed,
            "changed": self.changed,
            "reviewType": self.review.as_str(),
        })
    }
}

/// Every key `manifest` requests, with the canonical details of its rules
/// (empty for keys without detail).
pub fn keys(manifest: &Manifest) -> BTreeMap<String, BTreeSet<String>> {
    let permissions = &manifest.permissions;
    let mut keys: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for rule in &permissions.network {
        // Canonical JSON written by the schema; a validated rule always
        // has these three strings.
        let value: Value = serde_json::from_str(rule).unwrap_or(Value::Null);
        let key = format!(
            "network:{} {}{}",
            value["method"].as_str().unwrap_or_default(),
            value["origin"].as_str().unwrap_or_default(),
            value["path"].as_str().unwrap_or_default()
        );
        keys.entry(key).or_default().insert(rule.clone());
    }
    for link in &permissions.links {
        keys.entry(format!("link:{}{}", link.origin, link.path_prefix))
            .or_default();
    }
    if permissions.storage {
        keys.entry("storage".into()).or_default();
    }
    if permissions.clipboard_write {
        keys.entry("clipboardWrite".into()).or_default();
    }
    for name in &permissions.capabilities {
        keys.entry(format!("capability:{name}")).or_default();
    }
    for event in &permissions.game_events {
        keys.entry(format!("gameEvent:{event}")).or_default();
    }
    for account in &manifest.accounts {
        keys.entry(format!("account:{}", account.id))
            .or_default()
            .insert(account.canonical.clone());
    }
    keys
}

/// Whether an account of `current` receives an event type or reads a kind
/// of local data the same account of `previous` did not. They change no key
/// (no new consent), yet the review must look at them: a full review.
fn gains_events_or_local(previous: &Manifest, current: &Manifest) -> bool {
    current.accounts.iter().any(|account| {
        previous
            .accounts
            .iter()
            .find(|before| before.id == account.id)
            .is_some_and(|before| {
                account
                    .events
                    .iter()
                    .any(|event| !before.events.contains(event))
                    || account
                        .local
                        .iter()
                        .any(|data| !before.local.contains(data))
            })
    })
}

pub fn compare(previous: &Manifest, current: &Manifest) -> Comparison {
    let (before, after) = (keys(previous), keys(current));
    let added: Vec<String> = after
        .keys()
        .filter(|key| !before.contains_key(*key))
        .cloned()
        .collect();
    let removed = before
        .keys()
        .filter(|key| !after.contains_key(*key))
        .cloned()
        .collect();
    let changed: Vec<String> = after
        .iter()
        // Widened: a rule of the route that the previous version did not
        // have; dropping one of several rules narrows, which is no change.
        .filter(|(key, details)| before.get(*key).is_some_and(|old| !details.is_subset(old)))
        .map(|(key, _)| key.clone())
        .collect();
    let review = if added.is_empty()
        && changed.is_empty()
        && !gains_events_or_local(previous, current)
        && previous.on_demand == current.on_demand
    {
        ReviewType::Quick
    } else {
        ReviewType::Full
    };
    Comparison {
        added,
        removed,
        changed,
        review,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use overcrow_widget_schema::manifest::validate_manifest;

    fn manifest(permissions: Value) -> Manifest {
        let value = json!({
            "schemaVersion": 1,
            "apiVersion": 1,
            "id": "nova.lol-timers",
            "version": "1.0.0",
            "name": {"en": "Timers", "fr": "Minuteurs"},
            "sizing": {
                "fit": "none",
                "preferred": {"width": 200, "height": 100},
                "min": {"width": 200, "height": 100},
                "max": {"width": 200, "height": 100}
            },
            "permissions": permissions,
        });
        validate_manifest(value.to_string().as_bytes()).expect("valid test manifest")
    }

    fn route(path: &str, extra: Value) -> Value {
        let mut rule = json!({"method": "GET", "origin": "https://api.nova.gg", "path": path});
        if let (Value::Object(rule), Value::Object(extra)) = (&mut rule, extra) {
            rule.extend(extra);
        }
        rule
    }

    #[test]
    fn every_kind_of_authority_has_its_stable_key() {
        let keys = keys(&manifest(json!({
            "network": [route("/v1/timers", json!({}))],
            "storage": true,
            "clipboardWrite": true,
            "gameEvents": ["warframe.mission"],
            "links": [{"origin": "https://nova.gg", "pathPrefix": "/timers/"}, {"origin": "https://help.nova.gg"}],
        })));
        assert_eq!(
            keys.keys().collect::<Vec<_>>(),
            [
                "clipboardWrite",
                "gameEvent:warframe.mission",
                "link:https://help.nova.gg/",
                "link:https://nova.gg/timers/",
                "network:GET https://api.nova.gg/v1/timers",
                "storage",
            ]
        );
    }

    #[test]
    fn capabilities_are_keyed_by_name() {
        let keys = keys(&manifest(json!({"capabilities": ["fps.read"]})));
        assert!(keys.contains_key("capability:fps.read"), "{keys:?}");
    }

    #[test]
    fn a_new_route_needs_a_full_review() {
        let before = manifest(json!({"network": [route("/v1/timers", json!({}))]}));
        let after = manifest(json!({"network": [
            route("/v1/timers", json!({})),
            route("/v1/champions", json!({})),
        ]}));
        let comparison = compare(&before, &after);
        assert_eq!(
            comparison.added,
            ["network:GET https://api.nova.gg/v1/champions"]
        );
        assert!(comparison.removed.is_empty() && comparison.changed.is_empty());
        assert_eq!(comparison.review, ReviewType::Full);
    }

    #[test]
    fn removing_authority_is_a_quick_review() {
        let before =
            manifest(json!({"network": [route("/v1/timers", json!({}))], "storage": true}));
        let after = manifest(json!({"storage": true}));
        let comparison = compare(&before, &after);
        assert_eq!(
            comparison.removed,
            ["network:GET https://api.nova.gg/v1/timers"]
        );
        assert_eq!(comparison.review, ReviewType::Quick);
        assert_eq!(compare(&after, &after).review, ReviewType::Quick);
    }

    #[test]
    fn a_route_whose_rule_widens_is_changed_and_fully_reviewed() {
        let before = manifest(json!({"network": [route("/v1/timers", json!({}))]}));
        let after = manifest(json!({"network": [route(
            "/v1/timers",
            json!({"queryParams": {"region": {"type": "string", "maxLength": 8}}}),
        )]}));
        let comparison = compare(&before, &after);
        assert!(comparison.added.is_empty());
        assert_eq!(
            comparison.changed,
            ["network:GET https://api.nova.gg/v1/timers"]
        );
        assert_eq!(comparison.review, ReviewType::Full);
        assert_eq!(
            comparison.to_json()["reviewType"],
            json!("full"),
            "the JSON names the review"
        );
    }

    #[test]
    fn dropping_one_of_several_rules_of_a_route_is_no_widening() {
        let narrow = route("/v1/timers", json!({}));
        let wide = route(
            "/v1/timers",
            json!({"queryParams": {"region": {"type": "string", "maxLength": 8}}}),
        );
        let before = manifest(json!({"network": [narrow.clone(), wide]}));
        let after = manifest(json!({"network": [narrow]}));
        let comparison = compare(&before, &after);
        assert!(comparison.changed.is_empty() && comparison.added.is_empty());
        assert_eq!(comparison.review, ReviewType::Quick);
    }

    fn nova_account(origins: Value) -> Value {
        json!({
            "id": "nova",
            "name": "Nova",
            "mode": "key",
            "origins": origins,
            "send": {"header": "X-Nova-Key"},
            "key": {
                "format": {"charset": "alnum", "minLength": 16, "maxLength": 64},
                "page": "https://nova.gg/settings/keys"
            }
        })
    }

    #[test]
    fn an_account_is_keyed_by_its_id_with_its_declaration_as_detail() {
        let manifest = manifest(json!({
            "accounts": [nova_account(json!(["https://api.nova.gg"]))],
            "network": [route("/v1/timers", json!({"account": "nova"}))],
        }));
        let keys = keys(&manifest);
        let detail = keys.get("account:nova").expect("account key");
        assert_eq!(detail.len(), 1);
        let declaration: Value =
            serde_json::from_str(detail.iter().next().expect("detail")).expect("JSON");
        assert_eq!(declaration["send"]["header"], "X-Nova-Key");
        assert!(keys.contains_key("network:GET https://api.nova.gg/v1/timers"));
    }

    #[test]
    fn adding_an_account_needs_a_full_review() {
        let before = manifest(json!({"network": [route("/v1/timers", json!({}))]}));
        let after = manifest(json!({
            "accounts": [nova_account(json!(["https://api.nova.gg"]))],
            "network": [route("/v1/timers", json!({"account": "nova"}))],
        }));
        let comparison = compare(&before, &after);
        assert_eq!(comparison.added, ["account:nova"]);
        // The route that now carries the secret is widened too.
        assert_eq!(
            comparison.changed,
            ["network:GET https://api.nova.gg/v1/timers"]
        );
        assert_eq!(comparison.review, ReviewType::Full);
        // Back: the route's rule differs again, which the keys cannot tell
        // from a widening; the review stays full.
        let back = compare(&after, &before);
        assert_eq!(back.removed, ["account:nova"]);
        assert_eq!(back.changed, ["network:GET https://api.nova.gg/v1/timers"]);
        assert_eq!(back.review, ReviewType::Full);
    }

    #[test]
    fn any_change_of_the_declaration_is_changed() {
        let with = |origins: Value, send: Value| {
            let mut account = nova_account(origins);
            account["send"] = send;
            manifest(json!({
                "accounts": [account],
                "network": [route("/v1/timers", json!({"account": "nova"}))],
            }))
        };
        let before = with(
            json!(["https://api.nova.gg"]),
            json!({"header": "X-Nova-Key"}),
        );
        for after in [
            with(
                json!(["https://api.nova.gg", "https://cdn.nova.gg"]),
                json!({"header": "X-Nova-Key"}),
            ),
            with(json!(["https://api.nova.gg"]), json!({"query": "key"})),
        ] {
            let comparison = compare(&before, &after);
            assert_eq!(comparison.changed, ["account:nova"]);
            assert_eq!(comparison.review, ReviewType::Full);
        }
    }

    fn goals(entry: Value) -> Manifest {
        manifest(json!({
            "accounts": [entry],
            // A public endpoint: every variant below opens it.
            "network": [{"method": "GET", "origin": "https://api.twitch.tv", "path": "/helix/streams",
                         "account": "twitch"}],
        }))
    }

    #[test]
    fn an_integrated_service_is_an_account_key_detailed_by_its_declaration() {
        let manifest = goals(json!({"service": "twitch", "scopes": ["channel:read:goals"]}));
        let keys = keys(&manifest);
        let detail = keys.get("account:twitch").expect("account key");
        assert_eq!(
            detail.iter().collect::<Vec<_>>(),
            [r#"{"scopes":["channel:read:goals"],"service":"twitch"}"#]
        );
        // Adding the service needs a full review.
        let before = manifest_without_account();
        let comparison = compare(&before, &manifest);
        assert!(comparison.added.contains(&"account:twitch".to_owned()));
        assert_eq!(comparison.review, ReviewType::Full);
        // Any change of the declaration is changed: scopes, `required`.
        for after in [
            goals(json!({"service": "twitch", "scopes": ["channel:read:goals", "bits:read"]})),
            goals(json!({"service": "twitch"})),
            goals(json!({"service": "twitch", "scopes": ["channel:read:goals"], "required": true})),
        ] {
            let comparison = compare(&manifest, &after);
            assert_eq!(comparison.changed, ["account:twitch"]);
            assert_eq!(comparison.review, ReviewType::Full);
        }
    }

    /// A band drawn above the relic reward screen's cards, or below them,
    /// or an ordinary widget that follows the screen.
    fn relic_band(frame: Option<Value>) -> Manifest {
        let mut value = json!({
            "schemaVersion": 1,
            "apiVersion": 1,
            "id": "nova.relic-prices",
            "version": "1.0.0",
            "name": {"en": "Relic prices", "fr": "Prix des reliques"},
            "sizing": {
                "fit": "none",
                "preferred": {"width": 964, "height": 30},
                "min": {"width": 160, "height": 24},
                "max": {"width": 1376, "height": 40}
            },
            "permissions": {"gameEvents": ["warframe.relicRewards"]},
        });
        if let Some(frame) = frame {
            value["onDemand"] = json!({"during": "warframe.relicRewards", "frame": frame});
        }
        validate_manifest(value.to_string().as_bytes()).expect("valid test manifest")
    }

    #[test]
    fn a_change_of_on_demand_needs_a_full_review() {
        let above = relic_band(Some(json!({"side": "above", "margin": 4, "height": 30})));
        let below = relic_band(Some(json!({"side": "below", "margin": 4, "height": 30})));
        let ordinary = relic_band(None);
        for (before, after) in [(&ordinary, &above), (&above, &ordinary), (&above, &below)] {
            let comparison = compare(before, after);
            // Not a permission: no key changes.
            assert!(comparison.added.is_empty() && comparison.removed.is_empty());
            assert!(comparison.changed.is_empty());
            assert_eq!(comparison.review, ReviewType::Full);
        }
        assert_eq!(compare(&above, &above).review, ReviewType::Quick);
        assert!(!keys(&above).keys().any(|key| key.contains("onDemand")));
    }

    #[test]
    fn an_account_gaining_events_or_local_data_needs_a_full_review() {
        let before = goals(json!({"service": "twitch", "scopes": ["channel:read:goals"]}));
        let after = goals(
            json!({"service": "twitch", "scopes": ["channel:read:goals"],
                                  "events": ["channel.goal.begin"]}),
        );
        let comparison = compare(&before, &after);
        // No key changes: no justification, no new consent; a full review.
        assert!(comparison.added.is_empty() && comparison.changed.is_empty());
        assert_eq!(comparison.review, ReviewType::Full);
        // Dropping them asks for less: a quick review.
        assert_eq!(compare(&after, &before).review, ReviewType::Quick);
        assert_eq!(compare(&after, &after).review, ReviewType::Quick);
        let steam = |account: Value| {
            manifest(json!({
                "accounts": [account],
                "network": [{"method": "GET", "origin": "https://api.steampowered.com",
                             "path": "/ISteamUserStats/GetPlayerAchievements/v1/", "account": "steam"}],
            }))
        };
        let comparison = compare(
            &steam(json!({"service": "steam"})),
            &steam(json!({"service": "steam", "local": ["achievements"]})),
        );
        assert!(comparison.changed.is_empty());
        assert_eq!(comparison.review, ReviewType::Full);
    }

    fn manifest_without_account() -> Manifest {
        manifest(json!({
            "network": [{"method": "GET", "origin": "https://api.twitch.tv", "path": "/helix/streams"}],
        }))
    }
}
