#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CheatCommand {
    SpawnItem,
    RemoveItem,
    SetTime,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CheatPositionFailure {
    OutOfBounds,
    Disabled,
    Occupied { occupant_item_id: String },
}
