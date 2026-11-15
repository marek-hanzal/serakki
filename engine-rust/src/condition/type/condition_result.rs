/// One evaluation's deciding primitive. Authored position and hint are observations,
/// never cached gameplay state or a second Condition definition.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ConditionResult {
    pub active: bool,
    pub condition_uid: u32,
    pub rule_set_uid: Option<u32>,
    pub rule_index: usize,
    pub has_hint: bool,
}
