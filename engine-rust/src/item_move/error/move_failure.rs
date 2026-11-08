#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MoveFailure {
    NoRoute,
    NoInteraction,
}

impl MoveFailure {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::NoRoute => "no-route",
            Self::NoInteraction => "no-interaction",
        }
    }
}
