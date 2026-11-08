#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AtmosphereFailure {
    MissingAtmosphere,
    MissingSpace,
}

impl AtmosphereFailure {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::MissingAtmosphere => "missing-atmosphere",
            Self::MissingSpace => "missing-space",
        }
    }
}
