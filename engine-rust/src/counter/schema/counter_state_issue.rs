use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CounterStateIssueReason {
    Missing,
    Invalid,
    Unexpected,
}
