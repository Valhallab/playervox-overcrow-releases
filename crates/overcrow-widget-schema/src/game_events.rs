//! Game events, per game (`permissions.gameEvents`). A widget lists the
//! features of a game it follows, each `<game>.<feature>`, and the game's
//! service (`gameEvents.<game>.subscribe`) gives their state (`info`), their
//! latest events and the status of each feature, ready to show: PlayerVox
//! OverCrow names what comes from the game in the game's language and gives
//! stable IDs beside the names, real times in Unix milliseconds and
//! durations in seconds. Game events are not sensitive.
//!
//! Warframe is the first game. Its IDs are ours, in `snake_case`, and never
//! change, except a node's, which is the game's own key (`SolNode195`): the
//! one public data such as drop tables and the world state use.

/// A game's feature a widget may follow.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct GameEventFeature {
    /// The name a manifest lists: `<game>.<feature>`.
    pub name: &'static str,
    pub game: &'static str,
    pub feature: &'static str,
    /// The catalog feature a manifest that lists it requires.
    pub catalog_feature: &'static str,
    pub summary: &'static str,
}

/// The Warframe features of the first version. A reader that does not know
/// game events refuses the manifest.
pub const FEATURE_GAME_EVENTS_WARFRAME: &str = "game-events-warframe";

const fn warframe(
    name: &'static str,
    feature: &'static str,
    summary: &'static str,
) -> GameEventFeature {
    GameEventFeature {
        name,
        game: "warframe",
        feature,
        catalog_feature: FEATURE_GAME_EVENTS_WARFRAME,
        summary,
    }
}

/// The Path of Exile 2 features. A reader that does not know them refuses
/// the manifest.
pub const FEATURE_GAME_EVENTS_POE2: &str = "game-events-poe2";

const fn poe2(
    name: &'static str,
    feature: &'static str,
    summary: &'static str,
) -> GameEventFeature {
    GameEventFeature {
        name,
        game: "poe2",
        feature,
        catalog_feature: FEATURE_GAME_EVENTS_POE2,
        summary,
    }
}

/// Every feature a manifest may list in `gameEvents`.
pub const GAME_EVENT_FEATURES: &[GameEventFeature] = &[
    warframe(
        "warframe.location",
        "location",
        "Where the player is: orbiter, relay, hub, open world or mission.",
    ),
    warframe(
        "warframe.mission",
        "mission",
        "The mission chosen, loading, in progress or ended: node, planet, type, faction, enemy levels, Void Fissure era, modifiers, result, duration, and at the end the rotations earned and the credits.",
    ),
    warframe(
        "warframe.progress",
        "progress",
        "The progress of the mission: wave and its enemies, round, the rotations earned, the rotation of the next reward and when it comes.",
    ),
    warframe(
        "warframe.squad",
        "squad",
        "The names of the player and of their squad.",
    ),
    warframe(
        "warframe.eidolons",
        "eidolons",
        "Night and day on the Plains of Eidolon, and each Eidolon of the night: spawn, weak points, capture, kill or escape, to the millisecond.",
    ),
    warframe(
        "warframe.world",
        "world",
        "The world of the day and the week: Sortie, Archon Hunt, Void Fissures, the cycles of the open worlds, Baro Ki'Teer and the resets.",
    ),
    warframe(
        "warframe.rewards",
        "rewards",
        "What the node of the mission can reward, by table and rotation, with each item's chance, from Digital Extremes' drop tables.",
    ),
    poe2(
        "poe2.builds",
        "builds",
        "The builds of the game's builds folder, and one of them ready to show step by step: its passives with the game's images, its gems, item slots and the author's notes; and opening that folder.",
    ),
    poe2(
        "poe2.passives",
        "passives",
        "The passives taken, from the game's log, every character of the computer together.",
    ),
];

/// The feature named `name`, if a manifest may list it.
pub fn game_event_feature(name: &str) -> Option<&'static GameEventFeature> {
    GAME_EVENT_FEATURES
        .iter()
        .find(|feature| feature.name == name)
}

/// What a widget learns of each feature it may follow: `available` while
/// PlayerVox OverCrow follows it on this computer, `unavailable` when it
/// cannot (the game is not found, or writes in a way it does not know),
/// `undeclared` for a feature the manifest does not list.
pub const FEATURE_STATUSES: &[&str] = &["available", "unavailable", "undeclared"];

/// One of our IDs and its English name.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Named {
    pub id: &'static str,
    pub english: &'static str,
}

const fn named(id: &'static str, english: &'static str) -> Named {
    Named { id, english }
}

/// Warframe: the features, the words of the shapes and our IDs.
pub mod warframe {
    use super::{Named, named};

    /// The features, in the order of `info` and `features`.
    pub const FEATURES: &[&str] = &[
        "location", "mission", "progress", "squad", "eidolons", "world", "rewards",
    ];

    /// The tables of a node's rewards (`kind`): the mission's own, the
    /// caches of a Sabotage, Exterminate or Hive node, an additional one,
    /// and what each round of the Circuit gives.
    pub const REWARD_TABLE_KINDS: &[&str] = &["mission", "caches", "extra", "round"];

    /// Where a mission's reward tables come from (`rewards.source`): its
    /// node's, or a table of its own that replaces them: every
    /// Arbitration's, a Nightmare mission's (once, the rotation of its
    /// planet), a Sortie's (after its third mission), the Circuit's (each
    /// round).
    pub const REWARD_SOURCES: &[&str] = &["node", "arbitration", "sortie", "nightmare", "circuit"];

    /// How rare an item of a relic is (`WarframeRelicItem.rarity`), as
    /// the drop tables class it.
    pub const RELIC_RARITIES: &[&str] = &["common", "uncommon", "rare"];

    /// The Archon Shard of the week's Archon Hunt (`archonHunt.shard.id`):
    /// Boreal's azure, Amar's crimson, Nira's amber.
    pub const ARCHON_SHARDS: &[&str] = &["azure", "crimson", "amber"];

    /// The kinds of Nightwave challenge (`nightwave.challenges[].kind`).
    pub const NIGHTWAVE_KINDS: &[&str] = &["daily", "weekly", "elite"];

    /// What a tier of the Circuit gives for a choice of the week
    /// (`WarframeCircuitReward.part`): a Warframe's Neuroptics, Chassis
    /// and Systems blueprints and its own blueprint; a weapon's Incarnon
    /// Genesis adapter.
    pub const CIRCUIT_PARTS: &[&str] =
        &["neuroptics", "chassis", "systems", "blueprint", "incarnon"];

    /// What kind of item a reward is (`WarframeReward.category`): a
    /// widget's own icon for it while the item has no image.
    pub const REWARD_CATEGORIES: &[&str] = &[
        "relic",
        "mod",
        "resource",
        "blueprint",
        "warframe_part",
        "weapon_part",
        "arcane",
        "currency",
        "other",
    ];

    /// Where the player is (`location.kind`).
    pub const LOCATION_KINDS: &[&str] = &[
        "orbiter",
        "relay",
        "hub",
        "open_world",
        "mission",
        "dojo",
        "other",
    ];

    /// The steps of a mission (`mission.state`): chosen on the star chart
    /// (`selected`), loading, in progress, ended.
    pub const MISSION_STATES: &[&str] = &["selected", "loading", "in_progress", "ended"];

    /// How a mission ended, when the game says so.
    pub const RESULTS: &[&str] = &["succeeded", "failed", "aborted"];

    /// Reward rotations.
    pub const ROTATIONS: &[&str] = &["A", "B", "C"];

    /// The clock of a mission paid on time (`progress.clock`): `waiting`
    /// until it starts (a Survival's alarm panel), then `running`.
    pub const PROGRESS_CLOCKS: &[&str] = &["waiting", "running"];

    /// The game's languages (`session.language`), as Digital Extremes names
    /// them: `tc` is Traditional Chinese, `zh` Simplified Chinese.
    pub const LANGUAGES: &[&str] = &[
        "de", "en", "es", "fr", "it", "ja", "ko", "pl", "pt", "ru", "tc", "th", "tr", "uk", "zh",
    ];

    /// The languages PlayerVox OverCrow has the glossary's words in
    /// (`glossary.language`); the others read English.
    pub const GLOSSARY_LANGUAGES: &[&str] = &["en", "fr"];

    pub const MISSION_EVENTS: &[&str] = &[
        "mission_selected",
        "mission_loading",
        "mission_started",
        "mission_ended",
        "mission_left",
    ];
    pub const PROGRESS_EVENTS: &[&str] = &["wave_started", "reward_given"];
    pub const CYCLE_EVENTS: &[&str] = &["night_started", "day_started"];
    pub const EIDOLON_EVENTS: &[&str] = &[
        "eidolon_spawned",
        "weakpoint_destroyed",
        "eidolon_captured",
        "eidolon_killed",
        "eidolon_fled",
    ];
    pub const SQUAD_EVENTS: &[&str] = &["member_joined", "member_left"];
    pub const LOCATION_EVENTS: &[&str] = &["location_changed"];

    /// The feature an event type belongs to: a widget gets only the events
    /// of the features it lists.
    pub fn feature_of_event(event: &str) -> Option<&'static str> {
        [
            (MISSION_EVENTS, "mission"),
            (PROGRESS_EVENTS, "progress"),
            (CYCLE_EVENTS, "eidolons"),
            (EIDOLON_EVENTS, "eidolons"),
            (SQUAD_EVENTS, "squad"),
            (LOCATION_EVENTS, "location"),
        ]
        .into_iter()
        .find(|(events, _)| events.contains(&event))
        .map(|(_, feature)| feature)
    }

    /// What changes a mission (`mission.modifiers[].id`).
    pub const MODIFIERS: &[Named] = &[
        named("steel_path", "Steel Path"),
        named("arbitration", "Arbitration"),
        named("sortie", "Sortie"),
        named("archon_hunt", "Archon Hunt"),
        named("nightmare", "Nightmare"),
        named("void_storm", "Void Storm"),
        named("alert", "Alert"),
        named("lich", "Kuva Lich"),
    ];

    /// The planets and regions of the star chart (`planet.id`).
    pub const PLANETS: &[Named] = &[
        named("mercury", "Mercury"),
        named("venus", "Venus"),
        named("earth", "Earth"),
        named("mars", "Mars"),
        named("jupiter", "Jupiter"),
        named("saturn", "Saturn"),
        named("uranus", "Uranus"),
        named("neptune", "Neptune"),
        named("pluto", "Pluto"),
        named("ceres", "Ceres"),
        named("eris", "Eris"),
        named("sedna", "Sedna"),
        named("europa", "Europa"),
        named("void", "Void"),
        named("phobos", "Phobos"),
        named("deimos", "Deimos"),
        named("lua", "Lua"),
        named("kuva_fortress", "Kuva Fortress"),
        named("zariman", "Zariman"),
        named("duviri", "Duviri"),
        named("hollvania", "Höllvania"),
        named("dark_refractory", "Dark Refractory"),
    ];

    /// Mission types (`type.id`). A type outside this list is `null`.
    pub const MISSION_TYPES: &[Named] = &[
        named("assassination", "Assassination"),
        named("extermination", "Extermination"),
        named("survival", "Survival"),
        named("rescue", "Rescue"),
        named("sabotage", "Sabotage"),
        named("capture", "Capture"),
        named("spy", "Spy"),
        named("defense", "Defense"),
        named("mobile_defense", "Mobile Defense"),
        named("interception", "Interception"),
        named("hijack", "Hijack"),
        named("hive", "Hive"),
        named("excavation", "Excavation"),
        named("infested_salvage", "Infested Salvage"),
        named("rathuum", "Rathuum"),
        named("junction", "Junction"),
        named("pursuit", "Pursuit"),
        named("rush", "Rush"),
        named("assault", "Assault"),
        named("defection", "Defection"),
        named("free_roam", "Free Roam"),
        named("disruption", "Disruption"),
        named("void_flood", "Void Flood"),
        named("void_cascade", "Void Cascade"),
        named("void_armageddon", "Void Armageddon"),
        named("netracell", "Netracell"),
        named("alchemy", "Alchemy"),
        named("circuit", "The Circuit"),
        named("ascension", "Ascension"),
        named("legacyte_harvest", "Legacyte Harvest"),
        named("shrine_defense", "Shrine Defense"),
    ];

    /// Factions (`faction.id`).
    pub const FACTIONS: &[Named] = &[
        named("grineer", "Grineer"),
        named("corpus", "Corpus"),
        named("infested", "Infested"),
        named("corrupted", "Corrupted"),
        named("sentient", "Sentient"),
        named("narmer", "Narmer"),
        named("murmur", "The Murmur"),
        named("scaldra", "Scaldra"),
        named("techrot", "Techrot"),
        named("tenno", "Tenno"),
    ];

    /// Void Fissure eras (`fissure.id`, `era.id`).
    pub const ERAS: &[Named] = &[
        named("lith", "Lith"),
        named("meso", "Meso"),
        named("neo", "Neo"),
        named("axi", "Axi"),
        named("requiem", "Requiem"),
        named("omnia", "Omnia"),
    ];

    /// Places that are not a node (`location.place.id`, `voidTrader.relay.id`).
    pub const PLACES: &[Named] = &[
        named("drifter_camp", "Drifter's Camp"),
        named("larunda_relay", "Larunda Relay"),
        named("vesper_relay", "Vesper Relay"),
        named("strata_relay", "Strata Relay"),
        named("kronia_relay", "Kronia Relay"),
        named("orcus_relay", "Orcus Relay"),
        named("cetus", "Cetus"),
        named("fortuna", "Fortuna"),
        named("necralisk", "Necralisk"),
        named("sanctum_anatomica", "Sanctum Anatomica"),
        named("chrysalith", "Chrysalith"),
        named("hollvania_central_mall", "Höllvania Central Mall"),
        named("maroos_bazaar", "Maroo's Bazaar"),
        named("iron_wake", "Iron Wake"),
        named("plains_of_eidolon", "Plains of Eidolon"),
        named("orb_vallis", "Orb Vallis"),
        named("cambion_drift", "Cambion Drift"),
    ];

    /// The three Eidolons (`eidolon.id`).
    pub const EIDOLONS: &[Named] = &[
        named("teralyst", "Teralyst"),
        named("gantulyst", "Gantulyst"),
        named("hydrolyst", "Hydrolyst"),
    ];

    /// States of the open worlds' cycles (`cycles.*.state.id`): Cetus,
    /// day and night; Orb Vallis, warm and cold; Cambion Drift, Fass and
    /// Vome.
    pub const CYCLE_STATES: &[Named] = &[
        named("day", "Day"),
        named("night", "Night"),
        named("warm", "Warm"),
        named("cold", "Cold"),
        named("fass", "Fass"),
        named("vome", "Vome"),
    ];

    /// The conditions of a Sortie mission (`modifier.id` of the world).
    pub const SORTIE_MODIFIERS: &[Named] = &[
        named("energy_reduction", "Energy Reduction"),
        named("augmented_armor", "Augmented Enemy Armor"),
        named("augmented_shields", "Augmented Enemy Shields"),
        named("eximus_stronghold", "Eximus Stronghold"),
        named("impact_enhancement", "Enemy Physical Enhancement: Impact"),
        named(
            "puncture_enhancement",
            "Enemy Physical Enhancement: Puncture",
        ),
        named("slash_enhancement", "Enemy Physical Enhancement: Slash"),
        named("heat_enhancement", "Enemy Elemental Enhancement: Heat"),
        named("cold_enhancement", "Enemy Elemental Enhancement: Cold"),
        named(
            "electricity_enhancement",
            "Enemy Elemental Enhancement: Electricity",
        ),
        named("toxin_enhancement", "Enemy Elemental Enhancement: Toxin"),
        named("blast_enhancement", "Enemy Elemental Enhancement: Blast"),
        named(
            "corrosive_enhancement",
            "Enemy Elemental Enhancement: Corrosive",
        ),
        named("gas_enhancement", "Enemy Elemental Enhancement: Gas"),
        named(
            "magnetic_enhancement",
            "Enemy Elemental Enhancement: Magnetic",
        ),
        named(
            "radiation_enhancement",
            "Enemy Elemental Enhancement: Radiation",
        ),
        named("viral_enhancement", "Enemy Elemental Enhancement: Viral"),
        named("radiation_hazard", "Radiation Hazard"),
        named("electromagnetic_anomalies", "Electromagnetic Anomalies"),
        named("dense_fog", "Dense Fog"),
        named("fire", "Fire"),
        named("cryogenic_leakage", "Cryogenic Leakage"),
        named("extreme_cold", "Extreme Cold"),
        named("secondary_only", "Secondary Only"),
        named("shotgun_only", "Shotgun Only"),
        named("sniper_only", "Sniper Only"),
        named("assault_rifle_only", "Assault Rifle Only"),
        named("melee_only", "Melee Only"),
        named("bow_only", "Bow Only"),
    ];

    /// The bosses of the Sortie and the Archons of the Archon Hunt (`boss.id`).
    pub const BOSSES: &[Named] = &[
        named("captain_vor", "Captain Vor"),
        named("vay_hek", "Councilor Vay Hek"),
        named("sargas_ruk", "General Sargas Ruk"),
        named("kela_de_thaym", "Kela De Thaym"),
        named("lech_kril", "Lieutenant Lech Kril"),
        named("tyl_regor", "Tyl Regor"),
        named("alad_v", "Alad V"),
        named("ambulas", "Ambulas"),
        named("hyena_pack", "The Hyena Pack"),
        named("jackal", "Jackal"),
        named("nef_anyo", "Nef Anyo"),
        named("raptor", "The Raptor"),
        named("phorid", "Phorid"),
        named("lephantis", "Lephantis"),
        named("mutalist_alad_v", "Mutalist Alad V"),
        named("corrupted_vor", "Corrupted Vor"),
        named("archon_amar", "Archon Amar"),
        named("archon_nira", "Archon Nira"),
        named("archon_boreal", "Archon Boreal"),
    ];

    /// Damage types (`glossary.damage`): the physical three, then the
    /// elements.
    pub const DAMAGE_TYPES: &[Named] = &[
        named("impact", "Impact"),
        named("puncture", "Puncture"),
        named("slash", "Slash"),
        named("heat", "Heat"),
        named("cold", "Cold"),
        named("electricity", "Electricity"),
        named("toxin", "Toxin"),
        named("blast", "Blast"),
        named("corrosive", "Corrosive"),
        named("gas", "Gas"),
        named("magnetic", "Magnetic"),
        named("radiation", "Radiation"),
        named("viral", "Viral"),
    ];

    /// A Void Fissure of each era (`glossary.fissure`), the eras' IDs.
    pub const FISSURES: &[Named] = &[
        named("lith", "Lith Fissure"),
        named("meso", "Meso Fissure"),
        named("neo", "Neo Fissure"),
        named("axi", "Axi Fissure"),
        named("requiem", "Requiem Fissure"),
        named("omnia", "Omnia Fissure"),
    ];

    /// Activities of the game (`glossary.activity`).
    pub const ACTIVITIES: &[Named] = &[
        named("sortie", "Sortie"),
        named("archon_hunt", "Archon Hunt"),
        named("netracells", "Netracells"),
        named("circuit", "The Circuit"),
        named("nightwave", "Nightwave"),
        named("baro_ki_teer", "Baro Ki'Teer"),
        named("void_fissure", "Void Fissure"),
        named("arbitration", "Arbitration"),
        named("steel_path", "The Steel Path"),
        named("void_storm", "Void Storm"),
    ];

    /// A relic's refinements (`glossary.refinement`), from the least to
    /// the most refined.
    pub const REFINEMENTS: &[Named] = &[
        named("intact", "Intact"),
        named("exceptional", "Exceptional"),
        named("flawless", "Flawless"),
        named("radiant", "Radiant"),
    ];

    /// Other words of the game (`glossary.term`).
    pub const TERMS: &[Named] = &[
        named("reactant", "Reactant"),
        named("relic", "Relic"),
        named("credits", "Credits"),
    ];

    /// The glossary's groups (`glossary.<group>`), in order, with their
    /// words.
    pub const GLOSSARY: &[(&str, &[Named])] = &[
        ("damage", DAMAGE_TYPES),
        ("era", ERAS),
        ("fissure", FISSURES),
        ("activity", ACTIVITIES),
        ("place", PLACES),
        ("eidolon", EIDOLONS),
        ("faction", FACTIONS),
        ("cycle", CYCLE_STATES),
        ("term", TERMS),
        ("refinement", REFINEMENTS),
    ];

    /// The glossary in English (`WarframeGlossary`), as a host without the
    /// game's language gives it, and without any symbol yet.
    pub fn english_glossary() -> serde_json::Value {
        let mut glossary = serde_json::Map::new();
        glossary.insert("language".to_owned(), serde_json::json!("en"));
        for (group, words) in GLOSSARY {
            let words: serde_json::Map<String, serde_json::Value> = words
                .iter()
                .map(|word| (word.id.to_owned(), serde_json::json!(word.english)))
                .collect();
            glossary.insert((*group).to_owned(), serde_json::Value::Object(words));
        }
        let symbols: serde_json::Map<String, serde_json::Value> = DAMAGE_TYPES
            .iter()
            .map(|damage| (damage.id.to_owned(), serde_json::Value::Null))
            .collect();
        glossary.insert("icons".to_owned(), serde_json::json!({ "damage": symbols }));
        serde_json::Value::Object(glossary)
    }

    /// Modifier IDs only, the words of `WarframeModifier.id`.
    pub const MODIFIER_IDS: &[&str] = &[
        "steel_path",
        "arbitration",
        "sortie",
        "archon_hunt",
        "nightmare",
        "void_storm",
        "alert",
        "lich",
    ];
}

/// Path of Exile 2: the features and the words of the shapes. Its IDs are
/// the game's own: a passive's is its ID in the passive tree
/// (`strength89`), the same in a build file and in the game's log; a gem's
/// is its item ID (`Metadata/Items/Gems/SkillGemEarthquake`); an
/// ascendancy's is the game's (`Warrior1`).
pub mod poe2 {
    /// The features, in the order of `features`.
    pub const FEATURES: &[&str] = &["builds", "passives"];

    /// What a widget learns of each Path of Exile 2 feature: those of
    /// [`super::FEATURE_STATUSES`], and `absent` when the game, its builds
    /// folder or its log is not found on this computer.
    pub const FEATURE_STATUSES: &[&str] = &["available", "unavailable", "absent", "undeclared"];

    /// What a passive is (`Poe2Passive.kind`), as the tree draws it.
    pub const PASSIVE_KINDS: &[&str] = &[
        "small",
        "attribute",
        "notable",
        "keystone",
        "jewel",
        "ascendancy_small",
        "ascendancy_notable",
    ];

    /// Whether the passive tree is there (`Poe2Build.tree`).
    pub const TREE_STATUSES: &[&str] = &["ready", "pending", "unavailable"];

    /// The inventory slot of a build's item hint (`Poe2Slot.slot`).
    pub const SLOTS: &[&str] = &[
        "weapon", "offhand", "helmet", "body", "gloves", "boots", "amulet", "ring", "belt",
        "flask", "charm", "other",
    ];

    /// The colours of the game's markup in a note (`Poe2Segment.colour`).
    pub const COLOURS: &[&str] = &[
        "red", "orange", "yellow", "green", "blue", "indigo", "violet", "black", "white", "grey",
        "bronze", "silver", "gold", "unique",
    ];

    /// The feature an `info` member belongs to: the builds and the build
    /// shown are `builds`', the passives taken `passives`'.
    pub fn feature_of_info(member: &str) -> Option<&'static str> {
        match member {
            "builds" | "build" => Some("builds"),
            "taken" => Some("passives"),
            _ => None,
        }
    }
}
