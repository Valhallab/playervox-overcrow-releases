//! Path of Exile 2's game events: `poe2.builds` (the builds of the game's
//! builds folder, one ready to show step by step, and opening that folder)
//! and `poe2.passives` (the passives taken, from the game's log). A reader
//! that does not know them refuses the manifest: it needs the catalog
//! feature `game-events-poe2`.

use std::collections::BTreeSet;

use overcrow_widget_schema::catalog_v2::KNOWN_FEATURES;
use overcrow_widget_schema::game_events::{
    FEATURE_GAME_EVENTS_POE2, FEATURE_STATUSES, GAME_EVENT_FEATURES, game_event_feature, poe2,
};
use overcrow_widget_schema::limits::{
    ALL, MAX_POE2_BUILDS, MAX_POE2_GEMS, MAX_POE2_NOTE_BYTES, MAX_POE2_NOTE_LINES,
    MAX_POE2_NOTE_SEGMENTS, MAX_POE2_PAGE_SITE_BYTES, MAX_POE2_PASSIVES, MAX_POE2_SLOTS,
    MAX_POE2_STAT_BYTES, MAX_POE2_STATS, MAX_POE2_SUPPORTS, MAX_POE2_TAKEN, MAX_POE2_TEXT_BYTES,
};
use overcrow_widget_schema::manifest::{Manifest, validate_manifest};
use overcrow_widget_schema::results::{Shape, shape};
use overcrow_widget_schema::services::{Requirement, SERVICES, ServiceKind};
use serde_json::{Value, json};

fn widget(permissions: Value) -> Value {
    json!({
        "schemaVersion": 1,
        "apiVersion": 1,
        "id": "nova.builds",
        "version": "1.0.0",
        "name": {"en": "Builds", "fr": "Builds"},
        "sizing": {
            "fit": "height",
            "preferred": {"width": 320, "height": 480},
            "min": {"width": 240, "height": 160},
            "max": {"width": 640, "height": 960}
        },
        "permissions": permissions
    })
}

fn validate(value: &Value) -> Result<Manifest, &'static str> {
    validate_manifest(value.to_string().as_bytes()).map_err(|error| error.as_str())
}

fn matches(name: &str, value: &Value) -> bool {
    shape(name).expect("named shape").shape.matches(value)
}

#[test]
fn poe2_has_two_features() {
    let table: Vec<_> = GAME_EVENT_FEATURES
        .iter()
        .filter(|feature| feature.game == "poe2")
        .map(|feature| (feature.name, feature.feature, feature.catalog_feature))
        .collect();
    assert_eq!(
        table,
        [
            ("poe2.builds", "builds", "game-events-poe2"),
            ("poe2.passives", "passives", "game-events-poe2"),
        ]
    );
    assert_eq!(poe2::FEATURES, ["builds", "passives"]);
    assert_eq!(FEATURE_GAME_EVENTS_POE2, "game-events-poe2");
    assert!(KNOWN_FEATURES.contains(&FEATURE_GAME_EVENTS_POE2));
    assert!(game_event_feature("poe2.builds").is_some());
    assert!(game_event_feature("poe2.inventory").is_none());
    assert!(game_event_feature("poe2").is_none());
}

#[test]
fn a_widget_declares_the_poe2_features_it_follows() {
    let manifest = validate(&widget(json!({
        "gameEvents": ["poe2.builds", "poe2.passives"],
        "storage": true
    })))
    .expect("valid");
    assert_eq!(
        manifest.permissions.game_events,
        BTreeSet::from(["poe2.builds".to_owned(), "poe2.passives".to_owned()])
    );
    assert_eq!(
        manifest.features().into_iter().collect::<Vec<_>>(),
        [FEATURE_GAME_EVENTS_POE2]
    );
    // Beside a way out, still not sensitive.
    let online = validate(&widget(json!({
        "gameEvents": ["poe2.builds"],
        "links": [{"origin": "https://wiki.example.com"}]
    })))
    .expect("valid");
    assert!(!online.permissions.has_sensitive_capability());
    for unknown in [json!(["poe2.inventory"]), json!(["poe2.Builds"])] {
        assert!(
            validate(&widget(json!({ "gameEvents": unknown }))).is_err(),
            "{unknown}"
        );
    }
}

#[test]
fn one_subscription_and_two_gesture_actions() {
    let subscribe = SERVICES
        .iter()
        .find(|service| service.name == "gameEvents.poe2.subscribe")
        .expect("listed");
    assert_eq!(subscribe.requires, Requirement::Permission("gameEvents"));
    assert_eq!(subscribe.kind, ServiceKind::Subscribe);
    assert!(!subscribe.gesture);
    assert_eq!(
        subscribe
            .params
            .iter()
            .map(|field| (field.name, field.required))
            .collect::<Vec<_>>(),
        [("build", false)]
    );
    assert_eq!(subscribe.returns, Shape::Named("Poe2Events"));

    let open = SERVICES
        .iter()
        .find(|service| service.name == "gameEvents.poe2.openBuildsFolder")
        .expect("listed");
    assert_eq!(open.requires, Requirement::Permission("gameEvents"));
    assert_eq!(open.kind, ServiceKind::Call);
    // A gesture, no parameter: the widget never names a place.
    assert!(open.gesture);
    assert!(!open.confirm);
    assert!(open.params.is_empty());
    assert_eq!(open.returns, Shape::Null);

    let page = SERVICES
        .iter()
        .find(|service| service.name == "gameEvents.poe2.openBuildPage")
        .expect("listed");
    assert_eq!(page.requires, Requirement::Permission("gameEvents"));
    assert_eq!(page.kind, ServiceKind::Call);
    assert!(page.gesture);
    assert!(!page.confirm);
    // The build and the site the widget showed for it: never an address.
    assert_eq!(
        page.params
            .iter()
            .map(|field| (field.name, field.required))
            .collect::<Vec<_>>(),
        [("build", true), ("site", true)]
    );
    assert_eq!(page.returns, Shape::Null);
}

#[test]
fn a_build_names_the_site_of_its_page_or_none() {
    let mut value = full();
    assert_eq!(value["info"]["build"]["pageSite"], json!("builds.example"));
    value["info"]["build"]["pageSite"] = Value::Null;
    assert!(matches("Poe2Events", &value));
    // Required, a text or `null`, and only on the build shown.
    value["info"]["build"]["pageSite"] = json!({"url": "https://builds.example/slam"});
    assert!(!matches("Poe2Events", &value));
    let mut missing = full();
    missing["info"]["build"]
        .as_object_mut()
        .expect("a build")
        .remove("pageSite");
    assert!(!matches("Poe2Events", &missing));
    let mut listed = full();
    listed["info"]["builds"]["list"][0]["pageSite"] = json!("builds.example");
    assert!(!matches("Poe2Events", &listed));
}

fn levels() -> Value {
    json!({"min": 1, "max": 30})
}

fn note() -> Value {
    json!({
        "lines": [
            [
                {"text": "Take ", "colour": null, "bold": false, "italic": false},
                {"text": "Resolute Technique", "colour": "unique", "bold": true, "italic": false}
            ],
            [
                {"text": "before act 3", "colour": {"r": 255, "g": 128, "b": 0}, "bold": false, "italic": true}
            ]
        ],
        "truncated": false
    })
}

fn passive(id: &str, kind: &str) -> Value {
    json!({
        "id": id,
        "name": "Heavy Blade",
        "kind": kind,
        "stats": ["12% increased Melee Damage"],
        "note": null,
        "levels": null,
        "weaponSet": null,
        "icon": "asset:0000000000000001",
        "frame": {
            "allocated": "asset:0000000000000002",
            "canAllocate": "asset:0000000000000003",
            "unallocated": null
        }
    })
}

fn gem(name: Value) -> Value {
    json!({
        "id": "Metadata/Items/Gems/SkillGemBoneshatter",
        "name": name,
        "hint": "Boneshatter",
        "icon": null,
        "iconPending": true,
        "levels": levels(),
        "note": note()
    })
}

fn ascendancy() -> Value {
    json!({
        "id": "Warrior1",
        "name": "Titan",
        "class": "Warrior",
        "portrait": "asset:0000000000000004",
        "portraitPending": false
    })
}

fn build() -> Value {
    let mut skill = gem(json!("Boneshatter"));
    skill["supports"] = json!([gem(Value::Null)]);
    json!({
        "id": "0123456789abcdef",
        "name": "Nova's slam",
        "author": "nova",
        "ascendancy": ascendancy(),
        "updatedAt": 1_765_700_000_000_i64,
        "pageSite": "builds.example",
        "description": note(),
        "tree": "ready",
        "points": 3,
        "unknown": 1,
        "truncated": false,
        "steps": [
            {"passive": passive("heavy_blade", "notable"), "path": [passive("strength89", "attribute")]},
            {"passive": null, "path": [passive("melee12", "small")]}
        ],
        "gems": [skill],
        "slots": [{
            "slot": "ring",
            "index": 2,
            "x": 0,
            "y": 0,
            "levels": null,
            "unique": "Nova's Band",
            "note": null
        }]
    })
}

fn full() -> Value {
    json!({
        "playing": false,
        "features": {"builds": "available", "passives": "absent"},
        "info": {
            "builds": {
                "list": [{
                    "id": "0123456789abcdef",
                    "name": "Nova's slam",
                    "author": null,
                    "ascendancy": null,
                    "updatedAt": 1_765_700_000_000_i64
                }],
                "more": 0,
                "unreadable": 1
            },
            "build": build(),
            "taken": {"passives": [{"id": "strength89", "allocations": 2}], "more": 0}
        }
    })
}

#[test]
fn a_full_value_has_the_shape() {
    assert!(matches("Poe2Events", &full()));
    let mut empty = full();
    empty["info"] = json!({"builds": null, "build": null, "taken": null});
    assert!(matches("Poe2Events", &empty));
    // Records are exact.
    let mut extra = full();
    extra["info"]["build"]["path"] = json!("C:/Users/nova/builds/slam.build");
    assert!(!matches("Poe2Events", &extra));
}

#[test]
fn values_out_of_their_words_are_refused() {
    for (pointer, wrong) in [
        ("/features/builds", json!("missing")),
        ("/info/build/tree", json!("loading")),
        ("/info/build/steps/0/passive/kind", json!("mastery")),
        ("/info/build/slots/0/slot", json!("quiver")),
        ("/info/build/description/lines/0/1/colour", json!("magenta")),
        (
            "/info/build/description/lines/0/1/colour",
            json!({"r": 1, "g": 2}),
        ),
        ("/info/build/gems/0/icon", json!(12)),
    ] {
        let mut value = full();
        *value.pointer_mut(pointer).expect(pointer) = wrong;
        assert!(!matches("Poe2Events", &value), "{pointer}");
    }
}

#[test]
fn poe2_statuses_add_absent_to_the_shared_ones() {
    assert_eq!(
        poe2::FEATURE_STATUSES,
        ["available", "unavailable", "absent", "undeclared"]
    );
    // Warframe's do not change.
    assert_eq!(FEATURE_STATUSES, ["available", "unavailable", "undeclared"]);
    for status in poe2::FEATURE_STATUSES {
        let mut value = full();
        value["features"]["passives"] = json!(status);
        assert!(matches("Poe2Events", &value), "{status}");
    }
}

#[test]
fn info_members_belong_to_their_feature() {
    assert_eq!(poe2::feature_of_info("builds"), Some("builds"));
    assert_eq!(poe2::feature_of_info("build"), Some("builds"));
    assert_eq!(poe2::feature_of_info("taken"), Some("passives"));
    assert_eq!(poe2::feature_of_info("steps"), None);
}

#[test]
fn the_words_are_distinct_snake_case() {
    for list in [
        poe2::PASSIVE_KINDS,
        poe2::TREE_STATUSES,
        poe2::SLOTS,
        poe2::COLOURS,
    ] {
        let distinct: BTreeSet<_> = list.iter().collect();
        assert_eq!(distinct.len(), list.len());
        for word in list {
            assert!(
                word.bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte == b'_'),
                "{word}"
            );
        }
    }
}

#[test]
fn the_bounds_are_listed() {
    for (limit, value) in [
        (&MAX_POE2_BUILDS, 64),
        (&MAX_POE2_PASSIVES, 512),
        (&MAX_POE2_GEMS, 32),
        (&MAX_POE2_SUPPORTS, 12),
        (&MAX_POE2_SLOTS, 64),
        (&MAX_POE2_TAKEN, 2048),
        (&MAX_POE2_TEXT_BYTES, 128),
        (&MAX_POE2_STATS, 8),
        (&MAX_POE2_STAT_BYTES, 256),
        (&MAX_POE2_PAGE_SITE_BYTES, 64),
        (&MAX_POE2_NOTE_BYTES, 2048),
        (&MAX_POE2_NOTE_LINES, 32),
        (&MAX_POE2_NOTE_SEGMENTS, 64),
    ] {
        assert_eq!(limit.value, value, "{}", limit.key);
        assert!(
            ALL.iter().any(|listed| listed.key == limit.key),
            "{}",
            limit.key
        );
    }
}
