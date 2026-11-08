#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InputPlanFailure {
    MaterialStaleOrDuplicated,
    MaterialRetired,
    MaterialMissing,
}
