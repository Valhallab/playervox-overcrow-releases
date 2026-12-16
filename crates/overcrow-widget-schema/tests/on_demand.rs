//! The manifest's `onDemand` section: a widget drawn only while a moment of
//! a game lasts, in a frame beside what the game shows, without toolbar or
//! input. A reader that does not know it refuses the manifest: it needs the
//! catalog feature `on-demand`.

use overcrow_widget_schema::catalog_v2::KNOWN_FEATURES;
use overcrow_widget_schema::game_events::FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS;
use overcrow_widget_schema::manifest::{Manifest, validate_manifest};
use overcrow_widget_schema::on_demand::{
    FEATURE_ON_DEMAND, ON_DEMAND_FEATURES, OnDemand, Side, input_fields, needs_input,
};
use overcrow_widget_schema::permissions::CAPABILITIES;
use serde_json::{Value, json};

/// The band of prices above the cards.
fn widget() -> Value {
    json!({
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
        "permissions": {"storage": true, "gameEvents": ["warframe.relicRewards"]},
        "onDemand": {
            "during": "warframe.relicRewards",
            "frame": {"side": "above", "margin": 4, "height": 30}
        }
    })
}

fn validate(value: &Value) -> Result<Manifest, &'static str> {
    validate_manifest(value.to_string().as_bytes()).map_err(|error| error.as_str())
}

fn changed(change: impl FnOnce(&mut Value)) -> Result<Manifest, &'static str> {
    let mut value = widget();
    change(&mut value);
    validate(&value)
}

fn screen(cards: usize, card_width: u32, gap: u32) -> Value {
    let card = json!({"status": "unreadable", "item": null, "mine": false});
    json!({
        "state": "open",
        "openedAt": 1,
        "endsAt": null,
        "closedAt": null,
        "cards": vec![card; cards],
        "row": {"cardWidth": card_width, "gap": gap}
    })
}

#[test]
fn a_widget_declares_its_moment_and_its_frame() {
    let manifest = validate(&widget()).expect("valid");
    assert_eq!(
        manifest.on_demand,
        Some(OnDemand {
            during: "warframe.relicRewards",
            side: Side::Above,
            margin: 4,
            height: 30,
            min_width: 160,
            max_width: 1376,
        })
    );
    assert_eq!(
        manifest.features().into_iter().collect::<Vec<_>>(),
        [
            FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS,
            FEATURE_ON_DEMAND
        ]
    );
    assert_eq!(FEATURE_ON_DEMAND, "on-demand");
    assert!(KNOWN_FEATURES.contains(&FEATURE_ON_DEMAND));
    assert_eq!(ON_DEMAND_FEATURES, ["warframe.relicRewards"]);
    // Below the cards, at the bounds.
    let below = changed(|value| {
        value["onDemand"]["frame"] = json!({"side": "below", "margin": 120, "height": 24});
    })
    .expect("below");
    let on_demand = below.on_demand.expect("on demand");
    assert_eq!(
        (on_demand.side, on_demand.margin, on_demand.height),
        (Side::Below, 120, 24)
    );
    changed(|value| {
        value["sizing"]["max"]["height"] = json!(120);
        value["onDemand"]["frame"] = json!({"side": "above", "margin": 0, "height": 120});
    })
    .expect("largest");
    // Without the section, nothing on demand: the same widget is an
    // ordinary one.
    let ordinary = changed(|value| {
        value.as_object_mut().unwrap().remove("onDemand");
    })
    .expect("ordinary");
    assert_eq!(ordinary.on_demand, None);
    assert!(!ordinary.features().contains(FEATURE_ON_DEMAND));
}

#[test]
fn the_section_is_an_exact_record() {
    for change in [
        (|value: &mut Value| value["onDemand"]["x"] = json!(1)) as fn(&mut Value),
        |value| value["onDemand"]["frame"]["width"] = json!(964),
        |value| {
            value["onDemand"].as_object_mut().unwrap().remove("frame");
        },
        |value| {
            value["onDemand"]["frame"]
                .as_object_mut()
                .unwrap()
                .remove("margin");
        },
        |value| value["onDemand"] = json!("warframe.relicRewards"),
        |value| value["onDemand"]["frame"] = json!([]),
        |value| value["onDemand"]["during"] = json!(1),
        |value| value["onDemand"]["frame"]["side"] = json!(true),
        |value| value["onDemand"]["frame"]["margin"] = json!("4"),
        |value| value["onDemand"]["frame"]["height"] = json!(30.5),
    ] {
        assert_eq!(changed(change).err(), Some("shape"));
    }
}

#[test]
fn its_values_are_bounded() {
    for change in [
        (|value: &mut Value| {
            value["permissions"]["gameEvents"] = json!(["warframe.rewards"]);
            value["onDemand"]["during"] = json!("warframe.rewards");
        }) as fn(&mut Value),
        |value| value["onDemand"]["during"] = json!("warframe.relic_rewards"),
        |value| value["onDemand"]["frame"]["side"] = json!("left"),
        |value| value["onDemand"]["frame"]["side"] = json!("Above"),
        |value| value["onDemand"]["frame"]["margin"] = json!(-1),
        |value| value["onDemand"]["frame"]["margin"] = json!(121),
        |value| value["onDemand"]["frame"]["height"] = json!(0),
        |value| value["onDemand"]["frame"]["height"] = json!(121),
    ] {
        assert_eq!(changed(change).err(), Some("on_demand"));
    }
}

#[test]
fn its_moment_is_a_listed_game_event() {
    assert_eq!(
        changed(|value| value["permissions"]["gameEvents"] = json!(["warframe.mission"])).err(),
        Some("on_demand_event")
    );
    assert_eq!(
        changed(|value| {
            value["permissions"]
                .as_object_mut()
                .unwrap()
                .remove("gameEvents");
        })
        .err(),
        Some("on_demand_event")
    );
}

#[test]
fn it_takes_the_size_of_its_frame() {
    for change in [
        (|value: &mut Value| value["sizing"]["fit"] = json!("both")) as fn(&mut Value),
        |value| value["sizing"]["fit"] = json!("height"),
        |value| value["sizing"]["defaultMode"] = json!("manual"),
        |value| {
            value["sizing"]["min"]["height"] = json!(31);
            value["sizing"]["preferred"]["height"] = json!(31);
        },
        |value| {
            value["sizing"]["max"]["height"] = json!(29);
            value["sizing"]["preferred"]["height"] = json!(29);
        },
    ] {
        assert_eq!(changed(change).err(), Some("on_demand_sizing"));
    }
}

#[test]
fn it_has_no_toolbar_and_takes_no_input() {
    let refused = |change: fn(&mut Value)| {
        let mut value = widget();
        change(&mut value);
        (validate(&value).err(), input_fields(&value))
    };
    assert_eq!(
        refused(|value| {
            value["wrapper"] = json!({"menu": [{
                "type": "toggle", "id": "chance", "icon": "percent",
                "label": {"en": "Show the chance", "fr": "Afficher la chance"},
                "default": true
            }]});
        }),
        (Some("on_demand_input"), vec!["`wrapper`".to_owned()])
    );
    assert_eq!(
        refused(|value| {
            value["permissions"]["links"] = json!([{"origin": "https://market.example.com"}]);
            value["permissions"]["clipboardWrite"] = json!(true);
            value["permissions"]["capabilities"] = json!(["stopwatch.control", "fps.read"]);
        }),
        (
            Some("on_demand_input"),
            vec![
                "`permissions.links`".to_owned(),
                "`permissions.clipboardWrite`".to_owned(),
                "the capability `stopwatch.control`".to_owned()
            ]
        )
    );
    // What only reads stays: network, storage, read capabilities, a
    // clipboard declared off and empty lists.
    changed(|value| {
        value["permissions"]["network"] = json!([{
            "origin": "https://api.example.com",
            "method": "GET",
            "path": "/v1/prices"
        }]);
        value["permissions"]["capabilities"] =
            json!(["telemetry.read", "fps.read", "session.read", "game.read"]);
        value["permissions"]["clipboardWrite"] = json!(false);
        value["permissions"]["links"] = json!([]);
    })
    .expect("reads only");
}

#[test]
fn capabilities_of_no_use_without_input_are_listed() {
    let listed: Vec<_> = CAPABILITIES
        .iter()
        .filter(|capability| needs_input(capability))
        .map(|capability| capability.name)
        .collect();
    // Those with an account, which only its panel connects, and those that
    // only act on a click or a form.
    for name in [
        "playervox.rating.read",
        "playervox.rating.write",
        "playervox.reviews.read",
        "twitch.chat.read",
        "twitch.chat.compose",
        "stopwatch.control",
    ] {
        assert!(listed.contains(&name), "{name}: {listed:?}");
    }
    for name in [
        "telemetry.read",
        "fps.read",
        "session.read",
        "game.read",
        "stopwatch.read",
        "playervox.score.read",
    ] {
        assert!(!listed.contains(&name), "{name}: {listed:?}");
    }
}

#[test]
fn the_frame_is_as_wide_as_the_row() {
    let on_demand = validate(&widget())
        .expect("valid")
        .on_demand
        .expect("on demand");
    assert_eq!(on_demand.frame_size(&screen(4, 238, 4)), Some((964, 30)));
    assert_eq!(on_demand.frame_size(&screen(1, 238, 4)), Some((238, 30)));
    assert_eq!(on_demand.frame_size(&screen(4, 320, 32)), Some((1376, 30)));
    // Within the widget's widths.
    let narrow = OnDemand {
        min_width: 300,
        max_width: 600,
        ..on_demand
    };
    assert_eq!(narrow.frame_size(&screen(1, 160, 0)), Some((300, 30)));
    assert_eq!(narrow.frame_size(&screen(4, 238, 4)), Some((600, 30)));
    // A value without cards or row has no frame.
    assert_eq!(on_demand.frame_size(&screen(0, 238, 4)), None);
    assert_eq!(on_demand.frame_size(&json!({"cards": []})), None);
    assert_eq!(on_demand.frame_size(&Value::Null), None);
}
