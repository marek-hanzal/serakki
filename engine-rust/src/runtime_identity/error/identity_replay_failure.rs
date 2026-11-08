#[derive(Clone, Debug, PartialEq, Eq)]
pub enum IdentityReplayFailure {
    Exhausted { consumed: usize, provided: usize },
    Unused { consumed: usize, provided: usize },
}
