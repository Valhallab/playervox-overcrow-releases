//! The relic reward screen of Warframe, `warframe.relicRewards`: the cards
//! the squad chooses from, each with the item PlayerVox OverCrow recognized
//! on it. Its own catalog feature lets a reader that knows the other Warframe
//! features skip a widget that follows it.

use overcrow_widget_schema::catalog_v2::KNOWN_FEATURES;
use overcrow_widget_schema::game_events::{
    FEATURE_GAME_EVENTS_WARFRAME, FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS, game_event_feature,
    warframe::check_relic_rewards,
};
use overcrow_widget_schema::manifest::validate_manifest;
use overcrow_widget_schema::results::shape;
use serde_json::{Value, json};

fn item(id: &str, key: &str, name: &str) -> Value {
    json!({
        "id": id,
        "uniqueName": format!("/Lotus/Types/Recipes/Weapons/WeaponParts/{key}"),
        "name": name
    })
}

fn card(status: &str, item: Value, mine: bool) -> Value {
    json!({"status": status, "item": item, "mine": mine})
}

/// A screen open on four cards: two read, the player's own among them, one
/// still being read and one that could not be read.
fn screen() -> Value {
    json!({
        "state": "open",
        "openedAt": 1_793_000_340_000_u64,
        "endsAt": 1_793_000_355_000_u64,
        "closedAt": null,
        "cards": [
            card("read", item("paris_prime_grip", "ParisPrimeGrip", "Paris Prime - Prise"), true),
            card("read", item("forma_blueprint", "FormaBlueprint", "Forma (schéma)"), false),
            card("reading", Value::Null, false),
            card("unreadable", Value::Null, false)
        ],
        "row": {"cardWidth": 238, "gap": 4}
    })
}

fn check(value: &Value) -> Result<(), &'static str> {
    check_relic_rewards(value)
}

#[test]
fn the_feature_has_its_own_catalog_feature() {
    let feature = game_event_feature("warframe.relicRewards").expect("listed");
    assert_eq!(feature.game, "warframe");
    assert_eq!(feature.feature, "relicRewards");
    assert_eq!(
        feature.catalog_feature,
        FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS
    );
    assert_eq!(
        FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS,
        "game-events-warframe-relic-rewards"
    );
    assert!(KNOWN_FEATURES.contains(&FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS));
    // Alone, a widget needs only the new feature; beside another Warframe
    // feature, both.
    let features = |events: Value| {
        let manifest = json!({
            "schemaVersion": 1,
            "apiVersion": 1,
            "id": "nova.relics",
            "version": "1.0.0",
            "name": {"en": "Relics", "fr": "Reliques"},
            "sizing": {
                "fit": "height",
                "preferred": {"width": 300, "height": 170},
                "min": {"width": 200, "height": 96},
                "max": {"width": 480, "height": 480}
            },
            "permissions": {"gameEvents": events}
        });
        validate_manifest(manifest.to_string().as_bytes())
            .expect("valid")
            .features()
            .into_iter()
            .collect::<Vec<_>>()
    };
    assert_eq!(
        features(json!(["warframe.relicRewards"])),
        [FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS]
    );
    assert_eq!(
        features(json!(["warframe.mission", "warframe.relicRewards"])),
        [
            FEATURE_GAME_EVENTS_WARFRAME,
            FEATURE_GAME_EVENTS_WARFRAME_RELIC_REWARDS
        ]
    );
}

#[test]
fn a_screen_has_the_shape() {
    let named = shape("WarframeRelicRewards").expect("named shape");
    assert!(named.shape.matches(&screen()));
    check(&screen()).expect("valid");
    // Closed: the screen stays until the next one.
    let mut closed = screen();
    closed["state"] = json!("closed");
    closed["closedAt"] = json!(1_793_000_356_000_u64);
    check(&closed).expect("closed");
    // Without a known end.
    let mut open = screen();
    open["endsAt"] = Value::Null;
    check(&open).expect("no end");
    // One card, no gap.
    let mut one = screen();
    one["cards"] = json!([card("unreadable", Value::Null, false)]);
    one["row"] = json!({"cardWidth": 160, "gap": 0});
    check(&one).expect("one card");
    // Exact records: a field more or less is refused.
    for path in [&["row"][..], &["cards", "0"], &["cards", "0", "item"]] {
        let mut value = screen();
        let mut target = &mut value;
        for key in path {
            target = match key.parse::<usize>() {
                Ok(index) => &mut target[index],
                Err(_) => &mut target[*key],
            };
        }
        target["x"] = json!(1);
        assert!(!named.shape.matches(&value), "{path:?}");
        assert_eq!(
            check(&value),
            Err("not of the shape of `WarframeRelicRewards`")
        );
    }
    let mut value = screen();
    value.as_object_mut().unwrap().remove("row");
    assert!(check(&value).is_err());
    // No image, no text read: the item is our ID, the game's key and the
    // game's name.
    let Some(overcrow_widget_schema::results::Shape::Record(members)) =
        shape("WarframeRelicCardItem").map(|named| named.shape)
    else {
        panic!("a record");
    };
    let names: Vec<_> = members.iter().map(|member| member.name).collect();
    assert_eq!(names, ["id", "uniqueName", "name"]);
}

#[test]
fn cards_follow_their_status() {
    let with_cards = |cards: Value| {
        let mut value = screen();
        value["cards"] = cards;
        check(&value)
    };
    assert_eq!(with_cards(json!([])), Err("a screen has 1 to 4 cards"));
    let five = vec![card("unreadable", Value::Null, false); 5];
    assert_eq!(
        with_cards(Value::Array(five)),
        Err("a screen has 1 to 4 cards")
    );
    let exactly = Err("a card has an `item` exactly when its `status` is `read`");
    assert_eq!(
        with_cards(json!([card("read", Value::Null, false)])),
        exactly
    );
    for status in ["reading", "unreadable"] {
        assert_eq!(
            with_cards(json!([card(
                status,
                item("forma_blueprint", "FormaBlueprint", "Forma"),
                false
            )])),
            exactly,
            "{status}"
        );
        assert_eq!(
            with_cards(json!([card(status, Value::Null, true)])),
            Err("`mine` is only on a card that is `read`"),
            "{status}"
        );
    }
    let mine = item("forma_blueprint", "FormaBlueprint", "Forma");
    assert_eq!(
        with_cards(json!([
            card("read", mine.clone(), true),
            card("read", mine, true)
        ])),
        Err("at most one card is `mine`")
    );
    let mut value = screen();
    value["cards"][0]["status"] = json!("chosen");
    assert!(check(&value).is_err(), "an unknown status");
}

#[test]
fn an_item_is_the_games_and_never_the_text_read() {
    let with_item = |id: &str, key: &str, name: &str| {
        let mut value = screen();
        value["cards"][0]["item"] = json!({"id": id, "uniqueName": key, "name": name});
        check(&value)
    };
    let key = "/Lotus/Types/Recipes/Weapons/WeaponParts/ParisPrimeGrip";
    with_item("paris_prime_grip", key, "Paris Prime - Prise").expect("valid");
    with_item("paris_prime_grip_2", key, "Paris Prime — Prise").expect("digits and a dash");
    let refused = Err(
        "an item has a snake_case `id`, a `uniqueName` of the game (`/Lotus/…`, visible ASCII, at most 256 bytes) and a one-line `name` of at most 128 bytes",
    );
    let long_key = format!("/Lotus/{}", "a".repeat(250));
    let long_name = "a".repeat(129);
    for (id, key, name) in [
        ("", key, "Paris"),
        ("Paris_Prime", key, "Paris"),
        ("paris__prime", key, "Paris"),
        ("_paris", key, "Paris"),
        ("paris-prime", key, "Paris"),
        ("paris", "Lotus/Types/Paris", "Paris"),
        ("paris", "/Lotus/Types/Paris Prime", "Paris"),
        ("paris", "/Lotus/Types/Parisé", "Paris"),
        ("paris", long_key.as_str(), "Paris"),
        ("paris", key, ""),
        ("paris", key, " Paris"),
        ("paris", key, "Paris\nPrime"),
        ("paris", key, "Paris\u{7}"),
        ("paris", key, long_name.as_str()),
    ] {
        assert_eq!(with_item(id, key, name), refused, "{id:?} {key:?} {name:?}");
    }
    assert_eq!(format!("/Lotus/{}", "a".repeat(249)).len(), 256);
    with_item("paris", &format!("/Lotus/{}", "a".repeat(249)), "Paris").expect("256 bytes");
    with_item("paris", key, &"a".repeat(128)).expect("128 bytes");
}

#[test]
fn the_row_and_the_times_are_bounded() {
    let with_row = |width: u64, gap: u64| {
        let mut value = screen();
        value["row"] = json!({"cardWidth": width, "gap": gap});
        check(&value)
    };
    with_row(160, 0).expect("smallest");
    with_row(320, 32).expect("largest");
    for (width, gap) in [(159, 4), (321, 4), (238, 33)] {
        assert_eq!(
            with_row(width, gap),
            Err("`row.cardWidth` is 160 to 320 and `row.gap` 0 to 32"),
            "{width} {gap}"
        );
    }
    let mut value = screen();
    value["closedAt"] = json!(1_793_000_356_000_u64);
    assert_eq!(
        check(&value),
        Err("`closedAt` is set exactly when `state` is `closed`")
    );
    let mut value = screen();
    value["state"] = json!("closed");
    assert_eq!(
        check(&value),
        Err("`closedAt` is set exactly when `state` is `closed`")
    );
    let mut value = screen();
    value["endsAt"] = json!(1_793_000_339_999_u64);
    assert_eq!(
        check(&value),
        Err("`endsAt` and `closedAt` are not before `openedAt`")
    );
    let mut value = screen();
    value["state"] = json!("closed");
    value["closedAt"] = json!(1_793_000_339_999_u64);
    assert_eq!(
        check(&value),
        Err("`endsAt` and `closedAt` are not before `openedAt`")
    );
}
