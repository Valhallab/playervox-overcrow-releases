//! The manifest's `onDemand` section: a widget drawn only during a moment
//! of a game, one of its game event features, in a frame PlayerVox
//! OverCrow places beside what the game shows. One moment today:
//! `warframe.relicRewards`, the relic reward screen, the frame above or
//! below its row of cards and as wide as it.
//!
//! Its unit is the game's interface unit: a pixel at 1080p with the
//! interface at 100 %, the reference. An on-demand widget's logical pixel
//! is that unit; PlayerVox OverCrow converts it to the overlay's pixels at
//! the game's scale. The widget learns neither its place on the screen nor
//! the screen's size.
//!
//! The host draws an on-demand widget only while its moment lasts, in both
//! modes, without toolbar, wrapper frame or input, and keeps nothing of its
//! place; its VM runs while it is hidden. A frame that does not fit in the
//! game's window on its side of the cards is not drawn for that moment: the
//! host never moves it over the cards nor shrinks it.

use serde_json::Value;

use crate::limits::{MAX_ON_DEMAND_HEIGHT, MAX_ON_DEMAND_MARGIN};
use crate::model::{Field, ValueType};
use crate::permissions::{Capability, capability_named};
use crate::services::{Requirement, SERVICES, WRITE_INTENTS};

/// The catalog v2 feature of a manifest that declares `onDemand`: a reader
/// that does not know the section refuses the manifest.
pub const FEATURE_ON_DEMAND: &str = "on-demand";

/// The game event features a widget may be drawn during (`onDemand.during`).
pub const ON_DEMAND_FEATURES: &[&str] = &["warframe.relicRewards"];

/// The sides of the cards a frame may take (`onDemand.frame.side`).
pub const SIDES: &[&str] = &[Side::Above.as_str(), Side::Below.as_str()];

pub const ON_DEMAND_FIELDS: &[Field] = &[
    Field::required(
        "during",
        ValueType::Keyword(ON_DEMAND_FEATURES),
        "The game event feature whose moment draws the widget, listed in `permissions.gameEvents`. `warframe.relicRewards`: while the relic reward screen is open.",
    ),
    Field::required(
        "frame",
        ValueType::Record("OnDemandFrame"),
        "Where the widget is drawn: beside the row of cards, as wide as it.",
    ),
];

pub const FRAME_FIELDS: &[Field] = &[
    Field::required(
        "side",
        ValueType::Keyword(SIDES),
        "`above` the cards' top edge or `below` their bottom edge: the frame never covers them.",
    ),
    Field::required(
        "margin",
        ValueType::Integer {
            min: 0,
            max: MAX_ON_DEMAND_MARGIN.value as i64,
        },
        "Space between the frame and the cards, in game interface units.",
    ),
    Field::required(
        "height",
        ValueType::Integer {
            min: 1,
            max: MAX_ON_DEMAND_HEIGHT.value as i64,
        },
        "Height of the frame, in game interface units; within `sizing.min.height` and `sizing.max.height`.",
    ),
];

/// The side of the cards a frame takes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Side {
    Above,
    Below,
}

impl Side {
    /// Its name in the manifest.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Above => "above",
            Self::Below => "below",
        }
    }

    /// The side a manifest names, if any.
    pub fn named(name: &str) -> Option<Self> {
        [Self::Above, Self::Below]
            .into_iter()
            .find(|side| side.as_str() == name)
    }
}

/// A validated `onDemand` section. Units are game interface units.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct OnDemand {
    /// The game event feature whose moment draws the widget.
    pub during: &'static str,
    pub side: Side,
    /// Between the frame and the cards.
    pub margin: u32,
    pub height: u32,
    /// The widget's `sizing.min.width` and `sizing.max.width`: the bounds
    /// of the frame's width.
    pub min_width: u32,
    pub max_width: u32,
}

/// What a manifest declares that an on-demand widget can never use, each
/// named for a creator (`` `wrapper` ``…): the options menu (`wrapper`),
/// which only its toolbar opens; links and clipboard writes, which need a
/// click; an account, connected through its account panel; and the
/// capabilities of no use without input ([`needs_input`]). Empty when
/// nothing conflicts.
pub fn input_fields(manifest: &Value) -> Vec<String> {
    let permissions = &manifest["permissions"];
    let mut fields: Vec<String> = [
        ("wrapper", manifest.get("wrapper").is_some()),
        (
            "permissions.links",
            permissions["links"]
                .as_array()
                .is_some_and(|links| !links.is_empty()),
        ),
        (
            "permissions.clipboardWrite",
            permissions["clipboardWrite"] == true,
        ),
        (
            "permissions.accounts",
            permissions["accounts"]
                .as_array()
                .is_some_and(|accounts| !accounts.is_empty()),
        ),
    ]
    .into_iter()
    .filter(|(_, declared)| *declared)
    .map(|(name, _)| format!("`{name}`"))
    .collect();
    fields.extend(
        permissions["capabilities"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .filter_map(capability_named)
            .filter(|capability| needs_input(capability))
            .map(|capability| format!("the capability `{}`", capability.name)),
    );
    fields
}

/// Whether a capability is of no use without input: it needs an account,
/// or each service and write intent it opens acts only on a click or a
/// form.
pub fn needs_input(capability: &Capability) -> bool {
    if capability.account.is_some() {
        return true;
    }
    let required = Requirement::Capability(capability.name);
    let mut services = SERVICES
        .iter()
        .filter(|service| service.requires == required)
        .peekable();
    let intents = WRITE_INTENTS
        .iter()
        .any(|intent| intent.capability == capability.name);
    (services.peek().is_some() || intents) && services.all(|service| service.gesture)
}

impl OnDemand {
    /// The frame's size for a relic reward screen (`WarframeRelicRewards`):
    /// as wide as its row of cards, `n × cardWidth + (n − 1) × gap`, within
    /// the widget's `sizing` widths and centred on the row; `None` for a
    /// value without cards or row.
    pub fn frame_size(&self, rewards: &Value) -> Option<(u32, u32)> {
        let cards = u32::try_from(rewards["cards"].as_array()?.len()).ok()?;
        let card = u32::try_from(rewards["row"]["cardWidth"].as_u64()?).ok()?;
        let gap = u32::try_from(rewards["row"]["gap"].as_u64()?).ok()?;
        if cards == 0 {
            return None;
        }
        let row = cards
            .checked_mul(card)?
            .checked_add((cards - 1).checked_mul(gap)?)?;
        Some((row.max(self.min_width).min(self.max_width), self.height))
    }
}
