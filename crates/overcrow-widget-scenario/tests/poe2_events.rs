//! Path of Exile 2's game events in a scenario: a `gameEvents` step names
//! `poe2` and merges `info` members (`builds`, `build`, `taken`) into the
//! current value; the fake host completes and publishes the whole value of
//! `gameEvents.poe2.subscribe`. Path of Exile 2 has no session, glossary or
//! event: a step that gives one is refused at its path.

use std::collections::BTreeSet;

use overcrow_widget_scenario::{GameEvents, parse};
use serde_json::{Value, json};

fn scenario(steps: Value) -> Value {
    json!({"scenarioVersion": 1, "name": "builds", "steps": steps})
}

fn read(
    value: &Value,
) -> Result<overcrow_widget_scenario::Scenario, overcrow_widget_scenario::ScenarioError> {
    parse(&serde_json::to_vec(value).expect("bytes"))
}

fn declared(names: &[&str]) -> BTreeSet<String> {
    names.iter().map(|name| (*name).to_owned()).collect()
}

fn build(id: &str, name: &str) -> Value {
    json!({
        "id": id,
        "name": name,
        "tree": "ready",
        "steps": [{
            "passive": {
                "id": "heavy_blade",
                "name": "Heavy Blade",
                "kind": "notable",
                "frame": {}
            },
            "path": []
        }]
    })
}

#[test]
fn the_first_value_has_the_poe2_shape() {
    let declared = declared(&["poe2.builds"]);
    let games = GameEvents::new(&Default::default(), &declared);
    let start = games.start_values();
    assert_eq!(start.len(), 1);
    assert_eq!(start[0].0, "gameEvents.poe2.subscribe");
    assert_eq!(
        start[0].1,
        json!({
            "playing": true,
            "features": {"builds": "available", "passives": "undeclared"},
            "info": {"builds": null, "build": null, "taken": null}
        })
    );
}

#[test]
fn a_build_change_is_a_step() {
    let scenario = read(&scenario(json!([
        {"gameEvents": {"poe2": {
            "info": {
                "builds": {"list": [
                    {"id": "0000000000000001", "name": "Slam"},
                    {"id": "0000000000000002", "name": "Totems"}
                ]},
                "build": build("0000000000000001", "Slam")
            }
        }}},
        {"gameEvents": {"poe2": {
            "features": {"passives": "absent"},
            "info": {"build": build("0000000000000002", "Totems")}
        }}}
    ])))
    .expect("valid");
    let updates = scenario
        .game_event_updates(&declared(&["poe2.builds", "poe2.passives"]))
        .expect("played");
    assert_eq!(updates.len(), 2);
    let first = &updates[0].value;
    assert_eq!(first["info"]["builds"]["more"], json!(0));
    assert_eq!(
        first["info"]["build"]["steps"][0]["passive"]["stats"],
        json!([])
    );
    assert_eq!(
        first["info"]["build"]["steps"][0]["passive"]["frame"],
        json!({"allocated": null, "canAllocate": null, "unallocated": null})
    );
    let second = &updates[1].value;
    assert_eq!(second["features"]["passives"], json!("absent"));
    assert_eq!(second["info"]["build"]["name"], json!("Totems"));
}

#[test]
fn what_poe2_does_not_have_is_refused_at_its_path() {
    for (change, path) in [
        (
            json!({"session": {"startedAt": 1}}),
            "steps[0].gameEvents.poe2.session",
        ),
        (
            json!({"glossary": {"term": {}}}),
            "steps[0].gameEvents.poe2.glossary",
        ),
        (
            json!({"event": "build_changed"}),
            "steps[0].gameEvents.poe2.event",
        ),
        (
            json!({"features": {"builds": "gone"}}),
            "steps[0].gameEvents.poe2.features.builds",
        ),
        (
            json!({"info": {"steps": []}}),
            "steps[0].gameEvents.poe2.info.steps",
        ),
    ] {
        let scenario = match read(&scenario(json!([{"gameEvents": {"poe2": change}}]))) {
            Ok(scenario) => scenario,
            Err(error) => {
                assert_eq!(error.path, path, "{change}");
                continue;
            }
        };
        let error = scenario
            .game_event_updates(&declared(&["poe2.builds"]))
            .expect_err(path);
        assert_eq!(error.path, path, "{change}");
    }
}

/// Opening the builds folder is a call the game's source answers: a
/// scenario gives its answers under `fixtures.calls`, as for a provider's
/// call. The host's own calls stay refused there.
#[test]
fn the_scenario_answers_the_opening_of_the_builds_folder() {
    let read = |service: &str, replies: Value| {
        parse(
            &serde_json::to_vec(&json!({
                "scenarioVersion": 1,
                "name": "folder",
                "fixtures": {"calls": {service: replies}},
                "steps": [{"expect": {"fault": "none"}}],
            }))
            .expect("bytes"),
        )
    };
    let folder = "gameEvents.poe2.openBuildsFolder";
    read(
        folder,
        json!([{"value": null}, {"error": "unavailable"}, {"error": "busy"}]),
    )
    .expect("opened, then not there, then already opening");
    let error = read(folder, json!([{"value": {"path": "/x"}}])).expect_err("never a path");
    assert_eq!(
        error.path,
        "fixtures.calls.gameEvents.poe2.openBuildsFolder[0].value"
    );
    let error = read(folder, json!([{"error": "permission_denied"}])).expect_err("the host's own");
    assert_eq!(
        error.path,
        "fixtures.calls.gameEvents.poe2.openBuildsFolder[0].error"
    );
    // The page of a build is answered the same way: opened, no page, the
    // page moved to another site, already opening. Never an address.
    let page = "gameEvents.poe2.openBuildPage";
    read(
        page,
        json!([
            {"value": null},
            {"error": "unavailable"},
            {"error": "stale_context"},
            {"error": "busy"},
        ]),
    )
    .expect("opened, then no page, then another site, then already opening");
    let error = read(page, json!([{"value": "https://builds.example/a"}])).expect_err("no address");
    assert_eq!(
        error.path,
        "fixtures.calls.gameEvents.poe2.openBuildPage[0].value"
    );
    let error = read(page, json!([{"error": "gesture_required"}])).expect_err("the host's own");
    assert_eq!(
        error.path,
        "fixtures.calls.gameEvents.poe2.openBuildPage[0].error"
    );
    for (service, reply) in [
        ("gameEvents.poe2.openSomething", json!({"value": null})),
        ("gameEvents.poe2.subscribe", json!({"value": null})),
        ("storage.get", json!({"value": null})),
        ("links.open", json!({"value": null})),
    ] {
        let error = read(service, json!([reply])).expect_err(service);
        assert_eq!(error.path, format!("fixtures.calls.{service}"), "{service}");
    }
}
