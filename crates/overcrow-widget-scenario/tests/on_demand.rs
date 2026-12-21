//! An on-demand widget in a scenario: steps open and close Warframe's relic
//! reward screen with the fewest words, the widget is captured in the frame
//! of the screen's row of cards, only while the screen is open, and takes
//! no input.

use overcrow_widget_scenario::{DEFAULT_START_AT, Scenario, ScenarioError, Size, parse};
use overcrow_widget_schema::manifest::{Manifest, validate_manifest};
use serde_json::{Value, json};

fn manifest(on_demand: bool) -> Manifest {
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
        "onDemand": {
            "during": "warframe.relicRewards",
            "frame": {"side": "above", "margin": 4, "height": 30}
        }
    });
    if !on_demand {
        value.as_object_mut().unwrap().remove("onDemand");
    }
    validate_manifest(value.to_string().as_bytes()).expect("valid manifest")
}

fn read(value: &Value) -> Result<Scenario, ScenarioError> {
    parse(&serde_json::to_vec(value).expect("bytes"))
}

fn scenario(host: Value, steps: Value) -> Value {
    json!({"scenarioVersion": 1, "name": "relics", "host": host, "steps": steps})
}

fn item(id: &str, name: &str) -> Value {
    json!({"id": id, "uniqueName": format!("/Lotus/Types/Recipes/{id}"), "name": name})
}

fn screen(info: Value) -> Value {
    json!({"gameEvents": {"warframe": {"info": {"relicRewards": info}}}})
}

/// Opens a screen of four cards, reads the last two, closes it.
fn session() -> Value {
    scenario(
        json!({}),
        json!([
            {"expect": {"drawn": false}},
            screen(json!({"cards": [
                {"item": item("paris_prime_grip", "Paris Prime - Prise"), "mine": true},
                {"item": item("forma_blueprint", "Forma (schéma)")},
                {"status": "reading"},
                {"status": "reading"}
            ]})),
            {"expect": {"drawn": true, "image": "reading"}},
            {"advance": {"ms": 2000}},
            screen(json!({"cards": [
                {"item": item("paris_prime_grip", "Paris Prime - Prise"), "mine": true},
                {"item": item("forma_blueprint", "Forma (schéma)")},
                {"item": item("orthos_prime_handle", "Orthos Prime - Manche")},
                {}
            ], "endsAt": DEFAULT_START_AT + 15_000})),
            {"expect": {"text": ["Paris Prime - Prise"]}},
            {"advance": {"ms": 16_000}},
            screen(json!({"state": "closed"})),
            {"expect": {"drawn": false, "state": "running"}}
        ]),
    )
}

#[test]
fn a_screen_is_opened_read_and_closed_in_few_words() {
    let scenario = read(&session()).expect("valid");
    let manifest = manifest(true);
    scenario.check_against(&manifest).expect("on demand");
    let updates = scenario
        .game_event_updates(&manifest.permissions.game_events)
        .expect("played");
    let screens: Vec<_> = updates
        .iter()
        .map(|update| update.value["info"]["relicRewards"].clone())
        .collect();
    assert_eq!(
        updates[0].value["features"]["relicRewards"],
        json!("available")
    );
    assert_eq!(
        screens[0],
        json!({
            "state": "open",
            "openedAt": DEFAULT_START_AT,
            "endsAt": null,
            "closedAt": null,
            "cards": [
                {"status": "read", "item": item("paris_prime_grip", "Paris Prime - Prise"), "mine": true},
                {"status": "read", "item": item("forma_blueprint", "Forma (schéma)"), "mine": false},
                {"status": "reading", "item": null, "mine": false},
                {"status": "reading", "item": null, "mine": false}
            ],
            "row": {"cardWidth": 238, "gap": 4}
        })
    );
    // The same screen, read further: its opening time stays.
    assert_eq!(screens[1]["openedAt"], json!(DEFAULT_START_AT));
    assert_eq!(screens[1]["endsAt"], json!(DEFAULT_START_AT + 15_000));
    assert_eq!(screens[1]["cards"][2]["status"], json!("read"));
    assert_eq!(screens[1]["cards"][3]["status"], json!("unreadable"));
    // Closed at the step's time; the cards stay.
    assert_eq!(screens[2]["state"], json!("closed"));
    assert_eq!(screens[2]["closedAt"], json!(DEFAULT_START_AT + 18_000));
    assert_eq!(screens[2]["cards"], screens[1]["cards"]);
    // Captured in the frame of the row: 4 × 238 + 3 × 4. The fake host
    // closes a screen only when a step says so.
    let frame = Some(Size {
        width: 964,
        height: 30,
    });
    assert_eq!(
        scenario.on_demand_frames(&manifest).expect("frames"),
        [None, frame, frame, frame, frame, frame, frame, None, None]
    );
    assert!(
        scenario
            .on_demand_frames(&self::manifest(false))
            .expect("none")
            .is_empty()
    );
}

#[test]
fn a_closed_screen_is_followed_by_a_new_one() {
    let value = scenario(
        json!({}),
        json!([
            screen(json!({"cards": [{"item": item("forma_blueprint", "Forma")}], "row": {"cardWidth": 300}})),
            screen(json!({"state": "closed"})),
            {"advance": {"ms": 60_000}},
            screen(json!({"cards": [{}, {}]})),
            {"expect": {"drawn": true}},
            screen(Value::Null),
            {"expect": {"drawn": false}}
        ]),
    );
    let scenario = read(&value).expect("valid");
    let manifest = manifest(true);
    let updates = scenario
        .game_event_updates(&manifest.permissions.game_events)
        .expect("played");
    let first = &updates[0].value["info"]["relicRewards"];
    assert_eq!(first["row"], json!({"cardWidth": 300, "gap": 4}));
    let next = &updates[2].value["info"]["relicRewards"];
    assert_eq!(next["state"], json!("open"));
    assert_eq!(next["openedAt"], json!(DEFAULT_START_AT + 60_000));
    assert_eq!(next["closedAt"], Value::Null);
    assert_eq!(next["row"], json!({"cardWidth": 238, "gap": 4}));
    assert_eq!(
        next["cards"],
        json!([
            {"status": "unreadable", "item": null, "mine": false},
            {"status": "unreadable", "item": null, "mine": false}
        ])
    );
    assert_eq!(updates[3].value["info"]["relicRewards"], Value::Null);
    let frames = scenario.on_demand_frames(&manifest).expect("frames");
    assert_eq!(
        frames,
        [
            Some(Size {
                width: 300,
                height: 30
            }),
            None,
            None,
            Some(Size {
                width: 480,
                height: 30
            }),
            Some(Size {
                width: 480,
                height: 30
            }),
            None,
            None
        ]
    );
}

#[test]
fn a_screen_that_does_not_hold_together_is_refused() {
    for (info, path, message) in [
        (
            json!({"cards": []}),
            "steps[0].gameEvents.warframe.info.relicRewards",
            "a screen has 1 to 4 cards",
        ),
        (
            json!({"cards": [{"status": "read"}]}),
            "steps[0].gameEvents.warframe.info.relicRewards",
            "a card has an `item` exactly when its `status` is `read`",
        ),
        (
            json!({"cards": [{"mine": true}]}),
            "steps[0].gameEvents.warframe.info.relicRewards",
            "`mine` is only on a card that is `read`",
        ),
        (
            json!({"cards": [{"item": {"id": "forma", "uniqueName": "Forma", "name": "Forma"}}]}),
            "steps[0].gameEvents.warframe.info.relicRewards",
            "an item has a snake_case `id`, a `uniqueName` of the game (`/Lotus/…`, visible ASCII, at most 256 bytes) and a one-line `name` of at most 128 bytes",
        ),
        (
            json!({"cards": [{}], "row": {"cardWidth": 400}}),
            "steps[0].gameEvents.warframe.info.relicRewards",
            "`row.cardWidth` is 160 to 320 and `row.gap` 0 to 32",
        ),
        (
            json!({"cards": [{}], "picture": "card.png"}),
            "steps[0].gameEvents.warframe.info.relicRewards.picture",
            "no such member",
        ),
        (
            json!("open"),
            "steps[0].gameEvents.warframe.info.relicRewards",
            "an object or `null`",
        ),
    ] {
        let error = read(&scenario(json!({}), json!([screen(info.clone())]))).expect_err("refused");
        assert_eq!(
            (error.path.as_str(), error.message.as_str()),
            (path, message),
            "{info}"
        );
    }
    // A fixture or a published value holds together too.
    let mut whole = read(&session())
        .expect("valid")
        .game_event_updates(&manifest(true).permissions.game_events)
        .expect("played")[0]
        .value
        .clone();
    whole["info"]["relicRewards"]["cards"][0]["mine"] = json!(true);
    whole["info"]["relicRewards"]["cards"][1]["mine"] = json!(true);
    let published = json!({
        "scenarioVersion": 1,
        "name": "relics",
        "fixtures": {"subscriptions": {"gameEvents.warframe.subscribe": whole}},
        "steps": [{"expect": {"state": "running"}}]
    });
    let error = read(&published).expect_err("two cards are mine");
    assert_eq!(
        error.path,
        "fixtures.subscriptions.gameEvents.warframe.subscribe.info.relicRewards"
    );
    assert_eq!(error.message, "at most one card is `mine`");
}

#[test]
fn an_older_fixture_does_not_follow_the_screen() {
    let mut whole = read(&session())
        .expect("valid")
        .game_event_updates(&manifest(true).permissions.game_events)
        .expect("played")[0]
        .value
        .clone();
    whole["features"]
        .as_object_mut()
        .unwrap()
        .remove("relicRewards");
    whole["info"]
        .as_object_mut()
        .unwrap()
        .remove("relicRewards");
    let value = json!({
        "scenarioVersion": 1,
        "name": "older",
        "fixtures": {"subscriptions": {"gameEvents.warframe.subscribe": whole}},
        "steps": [{"expect": {"state": "running"}}]
    });
    let scenario = read(&value).expect("completed");
    let fixture = &scenario.fixtures.subscriptions["gameEvents.warframe.subscribe"];
    assert_eq!(fixture["features"]["relicRewards"], json!("undeclared"));
    assert_eq!(fixture["info"]["relicRewards"], Value::Null);
}

#[test]
fn an_on_demand_widget_takes_no_input_and_no_size() {
    let manifest = manifest(true);
    let opened = screen(json!({"cards": [{}]}));
    for (host, step, path, message) in [
        (
            json!({"size": {"width": 964, "height": 30}}),
            json!({"expect": {"state": "running"}}),
            "host.size",
            "an on-demand widget takes the size of its frame: remove `size`",
        ),
        (
            json!({"frame": true}),
            json!({"expect": {"state": "running"}}),
            "host.frame",
            "an on-demand widget has no wrapper frame: remove `frame`",
        ),
        (
            json!({}),
            json!({"host": {"size": {"width": 964, "height": 30}}}),
            "steps[1].host.size",
            "an on-demand widget takes the size of its frame: remove `size`",
        ),
        (
            json!({}),
            json!({"pointer": {"click": {"at": [10, 10]}}}),
            "steps[1].pointer",
            "an on-demand widget takes no input",
        ),
        (
            json!({}),
            json!({"key": {"key": "Enter"}}),
            "steps[1].key",
            "an on-demand widget takes no input",
        ),
        (
            json!({}),
            json!({"text": "forma"}),
            "steps[1].text",
            "an on-demand widget takes no input",
        ),
        (
            json!({}),
            json!({"menu": {"id": "chance"}}),
            "steps[1].menu",
            "an on-demand widget takes no input",
        ),
    ] {
        let value = scenario(host, json!([opened.clone(), step]));
        let error = read(&value)
            .expect("valid alone")
            .check_against(&manifest)
            .expect_err(path);
        assert_eq!(
            (error.path.as_str(), error.message.as_str()),
            (path, message)
        );
    }
    // A change of scale or mode stays.
    let value = scenario(
        json!({"scale": 1500, "mode": "passive"}),
        json!([opened, {"host": {"scale": 750}}, {"expect": {"drawn": true}}]),
    );
    read(&value)
        .expect("valid")
        .check_against(&manifest)
        .expect("scale and mode");
}

#[test]
fn nothing_is_captured_while_it_is_not_drawn() {
    let manifest = manifest(true);
    for (expect, member) in [
        (json!({"image": "empty"}), "image"),
        (json!({"text": ["Forma"]}), "text"),
        (json!({"noText": ["Forma"]}), "noText"),
    ] {
        let value = scenario(json!({}), json!([{"expect": expect}]));
        let error = read(&value)
            .expect("valid alone")
            .check_against(&manifest)
            .expect_err(member);
        assert_eq!(error.path, format!("steps[0].expect.{member}"));
        assert_eq!(
            error.message,
            "not drawn: no `warframe.relicRewards` moment lasts here; expect `drawn: false`"
        );
    }
    // Closed, the same.
    let value = scenario(
        json!({}),
        json!([
            screen(json!({"cards": [{}]})),
            screen(json!({"state": "closed"})),
            {"expect": {"image": "closed"}}
        ]),
    );
    let error = read(&value)
        .expect("valid alone")
        .check_against(&manifest)
        .expect_err("closed");
    assert_eq!(error.path, "steps[2].expect.image");
}

#[test]
fn a_frame_beyond_the_scenario_bound_is_refused() {
    let wide = scenario(
        json!({}),
        json!([
            screen(json!({"cards": [{}, {}, {}, {}], "row": {"cardWidth": 300, "gap": 8}})),
            {"expect": {"drawn": true}}
        ]),
    );
    let error = read(&wide)
        .expect("valid alone")
        .check_against(&manifest(true))
        .expect_err("1224 px");
    assert_eq!(error.path, "steps[0]");
    assert_eq!(
        error.message,
        "the frame is 1224 logical px wide, beyond the 1024 of a scenario: narrow the row of cards"
    );
}

#[test]
fn drawn_is_only_for_an_on_demand_widget() {
    let value = scenario(json!({}), json!([{"expect": {"drawn": true}}]));
    let error = read(&value)
        .expect("valid alone")
        .check_against(&manifest(false))
        .expect_err("not on demand");
    assert_eq!(error.path, "steps[0].expect.drawn");
    assert_eq!(
        error.message,
        "only an on-demand widget (`onDemand`) is drawn or not on its own"
    );
}

#[test]
fn another_game_leaves_the_frame_as_it_is() {
    let mut value = manifest(true).value;
    value["permissions"]["gameEvents"] = json!(["warframe.relicRewards", "poe2.passives"]);
    let manifest = validate_manifest(value.to_string().as_bytes()).expect("valid manifest");
    let scenario = read(&scenario(
        json!({}),
        json!([
            screen(json!({"cards": [{}, {}]})),
            {"gameEvents": {"poe2": {"features": {"passives": "absent"}}}},
            {"expect": {"drawn": true}}
        ]),
    ))
    .expect("valid");
    scenario.check_against(&manifest).expect("on demand");
    let frame = Some(Size {
        width: 480,
        height: 30,
    });
    assert_eq!(
        scenario.on_demand_frames(&manifest).expect("frames"),
        [frame, frame, frame]
    );
}
