#[derive(Clone, Debug, PartialEq, Eq)]
pub enum LineRunFailure {
    Disabled,
    RunWhileDisabled,
    InputUnavailable { input_index: usize },
}
