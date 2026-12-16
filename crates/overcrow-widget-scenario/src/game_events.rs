//! Game events in a scenario: the fake host of a game's service
//! (`gameEvents.warframe.subscribe`, `gameEvents.poe2.subscribe`). A
//! `gameEvents` step names one game and says what changes, in the words of
//! the service: `playing`, `session`, a feature's status, `info` members
//! merged into the current state, words of the glossary, and one event,
//! each only for a game whose service has it. The fake host keeps the whole value, completes
//! what the step leaves out (an absent nullable member is `null`, a list
//! `[]`, a count `0`, a time the step's time), numbers the event, and
//! publishes the value once it has the service's shape. Where the game
//! gives an image, a step names one of the scenario's `assets` as
//! `fixture:<name>`, as a fixture does; the runtime issues its handle.
//!
//! Warframe's relic reward screen (`info.relicRewards`) has its own
//! defaults: a step's screen is merged into the current one while it is
//! open and starts a new one otherwise; it is `open` unless the step says
//! `closed`, closes at the step's time, keeps its row of cards at the
//! reference (`cardWidth` 238, `gap` 4), and a card is `read` with an
//! `item`, `unreadable` without one.

use std::collections::{BTreeMap, BTreeSet};

use overcrow_widget_schema::game_events::{GAME_EVENT_FEATURES, poe2, warframe};
use overcrow_widget_schema::limits::SERVICE_EVENT_WINDOW;
use overcrow_widget_schema::results::{self, Member, Shape};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::{Fixtures, ScenarioError, present, service_returns};

/// A `gameEvents` step: one game, by name, and what changes.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(transparent)]
pub struct GameEventsStep(pub BTreeMap<String, GameStep>);

/// What changes in a game's events. Absent members keep their value.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GameStep {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playing: Option<bool>,
    /// `null` or `{ startedAt }`.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub session: Option<Value>,
    /// Feature name → one of the game's statuses (`available`,
    /// `unavailable`, `undeclared`…).
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    pub features: Map<String, Value>,
    /// Members of `info`, merged into the current ones: an object member
    /// merges into the current object, any other value replaces it.
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    pub info: Map<String, Value>,
    /// Words of the glossary, merged the same way (English at first).
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    pub glossary: Map<String, Value>,
    /// An event: its type, or `{ type, at?, <state> }` with the state its
    /// type carries; without it, the state is the matching `info` member.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub event: Option<Value>,
}

/// The service of a game's events.
pub fn game_service(game: &str) -> Option<&'static str> {
    overcrow_widget_schema::services::SERVICES
        .iter()
        .map(|service| service.name)
        .find(|name| {
            name.strip_prefix("gameEvents.")
                .and_then(|name| name.strip_suffix(".subscribe"))
                == Some(game)
        })
}

fn game_of_service(service: &str) -> Option<&str> {
    service
        .strip_prefix("gameEvents.")
        .and_then(|name| name.strip_suffix(".subscribe"))
        .filter(|game| game_service(game).is_some())
}

/// The feature an `info` member of `game` belongs to: the member of the
/// feature's name, or the game's own mapping.
fn feature_of_info(game: &str, member: &str) -> Option<&'static str> {
    match game {
        "poe2" => poe2::feature_of_info(member),
        _ => GAME_EVENT_FEATURES
            .iter()
            .find(|declared| declared.game == game && declared.feature == member)
            .map(|declared| declared.feature),
    }
}

/// The feature an event type of `game` belongs to.
pub fn feature_of_event(game: &str, event: &str) -> Option<&'static str> {
    match game {
        "warframe" => warframe::feature_of_event(event),
        _ => None,
    }
}

/// One value the fake host publishes.
#[derive(Clone, Debug, PartialEq)]
pub struct GameEventUpdate {
    /// The index of the step that made it.
    pub step: usize,
    pub service: &'static str,
    pub value: Value,
}

struct Game {
    value: Value,
    seq: u64,
}

/// The fake host of every game's events in one scenario run.
pub struct GameEvents {
    declared: BTreeSet<String>,
    initial: BTreeMap<String, Value>,
    games: BTreeMap<String, Game>,
}

impl GameEvents {
    /// Starts from the scenario's fixture values; a game without one starts
    /// playing, with nothing known, each feature `available` when
    /// `declared` lists it and `undeclared` otherwise.
    pub fn new(fixtures: &Fixtures, declared: &BTreeSet<String>) -> Self {
        Self {
            declared: declared.clone(),
            initial: fixtures
                .subscriptions
                .iter()
                .filter(|(service, _)| game_of_service(service).is_some())
                .map(|(service, value)| (service.clone(), value.clone()))
                .collect(),
            games: BTreeMap::new(),
        }
    }

    /// The first value of each game's service the manifest lists a feature
    /// of, for the games no fixture gives one: what the fake host sends at
    /// once when the widget subscribes.
    pub fn start_values(&self) -> Vec<(&'static str, Value)> {
        overcrow_widget_schema::services::SERVICES
            .iter()
            .filter_map(|service| {
                let game = game_of_service(service.name)?;
                let listed = self.declared.iter().any(|name| {
                    name.strip_prefix(game)
                        .is_some_and(|feature| feature.starts_with('.'))
                });
                (listed && !self.initial.contains_key(service.name))
                    .then(|| (service.name, self.default_value(game, service.name)))
            })
            .collect()
    }

    /// A `publish` step of a game's service sets its whole value.
    pub fn published(&mut self, service: &str, value: &Value) {
        if let Some(game) = game_of_service(service) {
            self.games.insert(game.to_owned(), game_from(value));
        }
    }

    /// Plays `step` at `now_ms`; `path` names the step in errors.
    pub fn apply(
        &mut self,
        path: &str,
        step: &GameEventsStep,
        now_ms: u64,
    ) -> Result<(&'static str, Value), ScenarioError> {
        let (game, change) = one_game(path, step)?;
        let service = game_service(game).expect("checked by one_game");
        let here = format!("{path}.gameEvents.{game}");
        let state = match self.games.remove(game) {
            Some(state) => state,
            None => match self.initial.get(service) {
                Some(value) => game_from(value),
                None => Game {
                    value: self.default_value(game, service),
                    seq: 0,
                },
            },
        };
        let state = change_game(&here, service, game, state, change, now_ms)?;
        let value = state.value.clone();
        self.games.insert(game.to_owned(), state);
        Ok((service, value))
    }

    /// The first value of a game's service, member by member of its shape:
    /// playing, each feature `available` or `undeclared`, nothing known, no
    /// event, Warframe's glossary in English.
    fn default_value(&self, game: &str, service: &str) -> Value {
        let features: Map<String, Value> = members(service, "features")
            .iter()
            .map(|member| {
                let declared = self.declared.contains(&format!("{game}.{}", member.name));
                (
                    member.name.to_owned(),
                    json!(if declared { "available" } else { "undeclared" }),
                )
            })
            .collect();
        let info: Map<String, Value> = members(service, "info")
            .iter()
            .map(|member| (member.name.to_owned(), Value::Null))
            .collect();
        let mut value = Map::new();
        for member in top_members(service) {
            let first = match member.name {
                "playing" => Value::Bool(true),
                "glossary" if game == "warframe" => warframe::english_glossary(),
                "features" => Value::Object(features.clone()),
                "info" => Value::Object(info.clone()),
                "events" => Value::Array(Vec::new()),
                _ => Value::Null,
            };
            value.insert(member.name.to_owned(), first);
        }
        Value::Object(value)
    }
}

/// A game's fixture value written without the glossary has the English
/// one, as the fake host's own first value; one written before the relic
/// reward screen existed does not follow it (`undeclared`, `null`).
pub(crate) fn complete_fixtures(fixtures: &mut Fixtures) {
    for (service, value) in &mut fixtures.subscriptions {
        if game_of_service(service) == Some("warframe")
            && let Some(object) = value.as_object_mut()
        {
            object
                .entry("glossary")
                .or_insert_with(warframe::english_glossary);
            for (member, absent) in [("features", json!("undeclared")), ("info", Value::Null)] {
                if let Some(Value::Object(members)) = object.get_mut(member) {
                    members.entry(RELIC_REWARDS).or_insert(absent);
                }
            }
        }
    }
}

/// Warframe's relic reward screen, an `info` member and a feature.
const RELIC_REWARDS: &str = "relicRewards";

/// A relic reward screen in `info`, at `path`, holds together: its cards,
/// items and times. Only Warframe's `info` has one.
pub(crate) fn check_relic_screen(path: &str, info: &Value) -> Result<(), ScenarioError> {
    let screen = &info[RELIC_REWARDS];
    if screen.is_null() {
        return Ok(());
    }
    warframe::check_relic_rewards(screen)
        .map_err(|message| ScenarioError::new(format!("{path}.{RELIC_REWARDS}"), message))
}

/// The relic reward screen after a step that gives `given`: `null`, or the
/// current screen with `given` merged in while it is open, a new screen
/// otherwise, with the defaults of the module's documentation. The
/// remaining members are completed with the rest of `info`.
fn relic_screen(
    here: &str,
    current: &Value,
    given: &Value,
    now_ms: u64,
) -> Result<Value, ScenarioError> {
    let mut screen = match given {
        Value::Null => return Ok(Value::Null),
        Value::Object(_) if current["state"] == "open" => merge(current, given),
        Value::Object(_) => given.clone(),
        _ => return Err(ScenarioError::new(here, "an object or `null`")),
    };
    let Some(object) = screen.as_object_mut() else {
        return Err(ScenarioError::new(here, "an object or `null`"));
    };
    let state = object
        .entry("state")
        .or_insert_with(|| json!("open"))
        .clone();
    if state == "closed" && object.get("closedAt").is_none_or(Value::is_null) {
        object.insert("closedAt".to_owned(), json!(now_ms));
    }
    // The row of cards at the reference: 1080p, the interface at 100 %.
    let reference = json!({"cardWidth": 238, "gap": 4});
    let row = match object.remove("row") {
        Some(row) => merge(&reference, &row),
        None => reference,
    };
    object.insert("row".to_owned(), row);
    if let Some(Value::Array(cards)) = object.get_mut("cards") {
        for card in cards.iter_mut().filter_map(Value::as_object_mut) {
            let read = card.get("item").is_some_and(|item| !item.is_null());
            card.entry("status")
                .or_insert_with(|| json!(if read { "read" } else { "unreadable" }));
        }
    }
    Ok(screen)
}

fn game_from(value: &Value) -> Game {
    let value = value.clone();
    let seq = value["events"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|event| event["seq"].as_u64())
        .max()
        .unwrap_or(0);
    Game { value, seq }
}

/// The single game a step names, among those with a service.
pub(crate) fn one_game<'a>(
    path: &str,
    step: &'a GameEventsStep,
) -> Result<(&'a str, &'a GameStep), ScenarioError> {
    let mut games = step.0.iter();
    match (games.next(), games.next()) {
        (Some((game, change)), None) if game_service(game).is_some() => Ok((game, change)),
        (Some((game, _)), None) => Err(ScenarioError::new(
            format!("{path}.gameEvents.{}", crate::report::neutral(game)),
            "no game of this name has events",
        )),
        _ => Err(ScenarioError::new(
            format!("{path}.gameEvents"),
            "name exactly one game",
        )),
    }
}

/// The members of the service's value.
fn top_members(service: &str) -> &'static [Member] {
    match service_returns(service).map(resolve) {
        Some(Shape::Record(top)) => top,
        _ => &[],
    }
}

/// The members of the record `member` of the service's value.
fn members(service: &str, member: &str) -> &'static [Member] {
    match top_members(service)
        .iter()
        .find(|item| item.name == member)
        .map(|item| resolve(item.shape))
    {
        Some(Shape::Record(members)) => members,
        _ => &[],
    }
}

/// `shape` with its names resolved.
fn resolve(shape: Shape) -> Shape {
    match shape {
        Shape::Named(name) => results::shape(name).map_or(shape, |named| resolve(named.shape)),
        other => other,
    }
}

fn change_game(
    here: &str,
    service: &'static str,
    game: &str,
    mut state: Game,
    change: &GameStep,
    now_ms: u64,
) -> Result<Game, ScenarioError> {
    // A step names only what the game's service has.
    for (name, given) in [
        ("session", change.session.is_some()),
        ("glossary", !change.glossary.is_empty()),
        ("event", change.event.is_some()),
    ] {
        let member = if name == "event" { "events" } else { name };
        if given && !top_members(service).iter().any(|item| item.name == member) {
            return Err(ScenarioError::new(
                format!("{here}.{name}"),
                format!("`{service}` has no `{member}`"),
            ));
        }
    }
    let Some(object) = state.value.as_object_mut() else {
        return Err(ScenarioError::new(
            here,
            "the current value is not an object",
        ));
    };
    if let Some(playing) = change.playing {
        object.insert("playing".to_owned(), Value::Bool(playing));
    }
    if let Some(session) = &change.session {
        let shape = member_shape(service, "session");
        let session = complete(
            &shape,
            Some(session),
            "session",
            &format!("{here}.session"),
            now_ms,
        )?;
        object.insert("session".to_owned(), session);
    }
    for (feature, status) in &change.features {
        let path = format!("{here}.features.{}", crate::report::neutral(feature));
        let Some(member) = members(service, "features")
            .iter()
            .find(|member| member.name == feature.as_str())
        else {
            return Err(ScenarioError::new(path, "no such feature"));
        };
        if !member.shape.matches(status) {
            let statuses = match member.shape {
                Shape::Keyword(words) => words
                    .iter()
                    .map(|word| format!("`{word}`"))
                    .collect::<Vec<_>>()
                    .join(", "),
                _ => String::from("a status"),
            };
            return Err(ScenarioError::new(path, format!("one of {statuses}")));
        }
        object["features"][feature] = status.clone();
    }
    if !change.glossary.is_empty() {
        let merged = merge(
            object.get("glossary").unwrap_or(&Value::Null),
            &Value::Object(change.glossary.clone()),
        );
        let glossary = complete(
            &member_shape(service, "glossary"),
            Some(&merged),
            "glossary",
            &format!("{here}.glossary"),
            now_ms,
        )?;
        object.insert("glossary".to_owned(), glossary);
    }
    if !change.info.is_empty() {
        let info_members = members(service, "info");
        for key in change.info.keys() {
            if !info_members
                .iter()
                .any(|member| member.name == key.as_str())
            {
                return Err(ScenarioError::new(
                    format!("{here}.info.{}", crate::report::neutral(key)),
                    "no such member",
                ));
            }
        }
        let mut given = change.info.clone();
        // The screen replaces the current one: a new screen keeps nothing
        // of the previous. Only Warframe's `info` has it (checked above).
        let screen = given
            .remove(RELIC_REWARDS)
            .map(|screen| {
                relic_screen(
                    &format!("{here}.info.{RELIC_REWARDS}"),
                    &object["info"][RELIC_REWARDS],
                    &screen,
                    now_ms,
                )
            })
            .transpose()?;
        let mut merged = merge(&object["info"], &Value::Object(given));
        if let (Some(screen), Some(members)) = (screen, merged.as_object_mut()) {
            members.insert(RELIC_REWARDS.to_owned(), screen);
        }
        let info = complete(
            &member_shape(service, "info"),
            Some(&merged),
            "info",
            &format!("{here}.info"),
            now_ms,
        )?;
        check_relic_screen(&format!("{here}.info"), &info)?;
        object.insert("info".to_owned(), info);
    }
    if let Some(event) = &change.event {
        let event = build_event(
            &format!("{here}.event"),
            service,
            game,
            object,
            event,
            state.seq + 1,
            now_ms,
        )?;
        state.seq += 1;
        let events = object
            .entry("events")
            .or_insert_with(|| Value::Array(Vec::new()));
        if let Value::Array(events) = events {
            events.push(event);
            let window = usize::try_from(SERVICE_EVENT_WINDOW.value).unwrap_or(usize::MAX);
            if events.len() > window {
                events.drain(..events.len() - window);
            }
        }
    }
    // A scenario's image stands for a handle the runtime issues.
    let mut issue =
        |name: &str| crate::valid_name(name).then(|| "asset:0000000000000000".to_owned());
    if !service_returns(service).is_some_and(|shape| {
        crate::resolve_assets(&shape, &state.value, &mut issue)
            .is_some_and(|resolved| shape.matches(&resolved))
    }) {
        return Err(ScenarioError::new(
            here,
            format!("the value does not have the shape of the `{service}` result"),
        ));
    }
    Ok(state)
}

/// `fixture:<name>`, a name of the scenario's `assets`.
fn is_fixture_image(value: &Value) -> bool {
    value
        .as_str()
        .and_then(|text| text.strip_prefix(crate::FIXTURE_ASSET_PREFIX))
        .is_some_and(crate::valid_name)
}

fn member_shape(service: &str, member: &str) -> Shape {
    match service_returns(service).map(resolve) {
        Some(Shape::Record(top)) => top
            .iter()
            .find(|item| item.name == member)
            .map_or(Shape::Json, |item| item.shape),
        _ => Shape::Json,
    }
}

/// The alternative of the game's event shape whose `type` names `event`:
/// the member it carries beside `seq`, `at` and `type`, if any.
fn event_form(service: &str, event: &str) -> Option<Option<Member>> {
    let Shape::List(item) = member_shape(service, "events") else {
        return None;
    };
    let Shape::OneOf(alternatives) = resolve(*item) else {
        return None;
    };
    alternatives.iter().find_map(|alternative| {
        let Shape::Record(members) = resolve(*alternative) else {
            return None;
        };
        let named = members.iter().any(|member| {
            member.name == "type"
                && matches!(member.shape, Shape::Keyword(words) if words.contains(&event))
        });
        named.then(|| {
            members
                .iter()
                .find(|member| !matches!(member.name, "seq" | "at" | "type"))
                .copied()
        })
    })
}

#[allow(clippy::too_many_arguments)]
fn build_event(
    path: &str,
    service: &str,
    game: &str,
    value: &Map<String, Value>,
    event: &Value,
    seq: u64,
    now_ms: u64,
) -> Result<Value, ScenarioError> {
    let empty = Map::new();
    let (kind, given) = match event {
        Value::String(kind) => (kind.as_str(), &empty),
        Value::Object(given) => match given.get("type").and_then(Value::as_str) {
            Some(kind) => (kind, given),
            None => return Err(ScenarioError::new(path, "an event names its `type`")),
        },
        _ => return Err(ScenarioError::new(path, "a type or `{ type, … }`")),
    };
    if feature_of_event(game, kind).is_none() {
        return Err(ScenarioError::new(path, "no event of this type"));
    }
    let Some(carried) = event_form(service, kind) else {
        return Err(ScenarioError::new(path, "no event of this type"));
    };
    let mut out = Map::new();
    out.insert("seq".to_owned(), json!(seq));
    let at = match given.get("at") {
        Some(at) if Shape::Integer.matches(at) => at.clone(),
        Some(_) => {
            return Err(ScenarioError::new(
                format!("{path}.at"),
                "Unix milliseconds",
            ));
        }
        None => json!(now_ms),
    };
    out.insert("at".to_owned(), at);
    out.insert("type".to_owned(), json!(kind));
    for key in given.keys() {
        let known = matches!(key.as_str(), "type" | "at")
            || carried.is_some_and(|member| member.name == key.as_str());
        if !known {
            return Err(ScenarioError::new(
                path,
                format!("this type carries no `{}`", crate::report::neutral(key)),
            ));
        }
    }
    if let Some(member) = carried {
        let state = match given.get(member.name) {
            Some(state) => complete(
                &member.shape,
                Some(state),
                member.name,
                &format!("{path}.{}", member.name),
                now_ms,
            )?,
            None => match current_state(value, member.name) {
                Some(state) => state,
                None => {
                    return Err(ScenarioError::new(
                        path,
                        format!(
                            "give the event's `{}`, or set it in `info` first",
                            member.name
                        ),
                    ));
                }
            },
        };
        out.insert(member.name.to_owned(), state);
    }
    Ok(Value::Object(out))
}

/// The state an event carries when the step does not give it: the `info`
/// member of the same name, or the latest Eidolon of the night.
fn current_state(value: &Map<String, Value>, name: &str) -> Option<Value> {
    let info = value.get("info")?;
    let state = match name {
        "eidolon" => info["eidolons"]["hunts"].as_array()?.last()?.clone(),
        _ => info.get(name)?.clone(),
    };
    (!state.is_null()).then_some(state)
}

/// `patch` merged into `current`: objects member by member, anything else
/// replaced.
fn merge(current: &Value, patch: &Value) -> Value {
    match (current, patch) {
        (Value::Object(current), Value::Object(patch)) => {
            let mut merged = current.clone();
            for (key, value) in patch {
                let next = merge(current.get(key).unwrap_or(&Value::Null), value);
                merged.insert(key.clone(), next);
            }
            Value::Object(merged)
        }
        (_, patch) => patch.clone(),
    }
}

/// `value` completed to `shape`: an absent nullable member is `null`, a
/// list `[]`, a boolean `false`, a time (`…At`, `since`) `now_ms` and
/// another integer `0`; any other absent member, a value of the wrong
/// shape or an unknown member is an error at its path.
fn complete(
    shape: &Shape,
    value: Option<&Value>,
    name: &str,
    path: &str,
    now_ms: u64,
) -> Result<Value, ScenarioError> {
    match shape {
        Shape::Named(named) => match results::shape(named) {
            Some(named) => complete(&named.shape, value, name, path, now_ms),
            None => Err(ScenarioError::new(path, "unknown shape")),
        },
        Shape::Nullable(inner) => match value {
            None | Some(Value::Null) => Ok(Value::Null),
            Some(value) => complete(inner, Some(value), name, path, now_ms),
        },
        Shape::Record(members) => {
            let empty = Map::new();
            let object = match value {
                None => &empty,
                Some(Value::Object(object)) => object,
                Some(_) => return Err(ScenarioError::new(path, "an object")),
            };
            if let Some(key) = object
                .keys()
                .find(|key| !members.iter().any(|member| member.name == key.as_str()))
            {
                return Err(ScenarioError::new(
                    format!("{path}.{}", crate::report::neutral(key)),
                    "no such member",
                ));
            }
            let mut out = Map::new();
            for member in *members {
                let completed = complete(
                    &member.shape,
                    object.get(member.name),
                    member.name,
                    &format!("{path}.{}", member.name),
                    now_ms,
                )?;
                out.insert(member.name.to_owned(), completed);
            }
            Ok(Value::Object(out))
        }
        Shape::List(item) => match value {
            None => Ok(Value::Array(Vec::new())),
            Some(Value::Array(items)) => items
                .iter()
                .enumerate()
                .map(|(index, entry)| {
                    complete(item, Some(entry), name, &format!("{path}[{index}]"), now_ms)
                })
                .collect::<Result<Vec<_>, _>>()
                .map(Value::Array),
            Some(_) => Err(ScenarioError::new(path, "a list")),
        },
        Shape::Integer if value.is_none() => Ok(if name.ends_with("At") || name == "since" {
            json!(now_ms)
        } else {
            json!(0)
        }),
        Shape::Bool if value.is_none() => Ok(Value::Bool(false)),
        // One of the scenario's images; its name is checked against
        // `assets` with the whole scenario.
        Shape::Asset if value.is_some_and(is_fixture_image) => {
            Ok(value.cloned().unwrap_or_default())
        }
        // Rewards are the node's unless a step says whose; an item is of
        // no kind in particular unless it says one.
        Shape::Keyword(words) if value.is_none() && *words == warframe::REWARD_SOURCES => {
            Ok(json!("node"))
        }
        Shape::Keyword(words) if value.is_none() && *words == warframe::REWARD_CATEGORIES => {
            Ok(json!("other"))
        }
        _ => match value {
            None => Err(ScenarioError::new(path, "missing")),
            Some(value) if shape.matches(value) => Ok(value.clone()),
            Some(_) => Err(ScenarioError::new(path, "not of the expected shape")),
        },
    }
}

/// The features of the game a step changes, each with the path that names
/// it: its `info` members, the features it sets other than `undeclared`,
/// and its event's.
pub(crate) fn touched_features(path: &str, step: &GameEventsStep) -> Vec<(String, String)> {
    let Ok((game, change)) = one_game(path, step) else {
        return Vec::new();
    };
    let here = format!("{path}.gameEvents.{game}");
    let known = |feature: &str| {
        GAME_EVENT_FEATURES
            .iter()
            .any(|declared| declared.game == game && declared.feature == feature)
    };
    let mut touched = Vec::new();
    for key in change.info.keys() {
        if let Some(feature) = feature_of_info(game, key) {
            touched.push((format!("{here}.info.{key}"), format!("{game}.{feature}")));
        }
    }
    // A mission's rewards belong to their own feature.
    if game == "warframe"
        && change
            .info
            .get("mission")
            .and_then(|mission| mission.get("rewards"))
            .is_some_and(|rewards| !rewards.is_null())
    {
        touched.push((
            format!("{here}.info.mission.rewards"),
            "warframe.rewards".to_owned(),
        ));
    }
    for (key, status) in &change.features {
        if known(key) && *status != "undeclared" {
            touched.push((format!("{here}.features.{key}"), format!("{game}.{key}")));
        }
    }
    let kind = match &change.event {
        Some(Value::String(kind)) => Some(kind.as_str()),
        Some(Value::Object(event)) => event.get("type").and_then(Value::as_str),
        _ => None,
    };
    if let Some(feature) = kind.and_then(|kind| feature_of_event(game, kind)) {
        touched.push((format!("{here}.event"), format!("{game}.{feature}")));
    }
    touched
}
