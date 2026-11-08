#[derive(Clone, Debug, PartialEq, Eq)]
pub enum LineRunFailure {
    Disabled,
    InputUnavailable { input_index: usize },
}
