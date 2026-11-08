#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MoveFailure {
    Held,
    NoRoute,
    NoInteraction,
}

impl MoveFailure {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Held => "held",
            Self::NoRoute => "no-route",
            Self::NoInteraction => "no-interaction",
        }
    }
}
