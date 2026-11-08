#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InputPlanFailure {
    PayerChanged,
    CounterMissing,
    CounterMinimum,
    MaterialStaleOrDuplicated,
    MaterialRetired,
    MaterialMissing,
}
