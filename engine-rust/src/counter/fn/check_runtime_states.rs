use std::collections::BTreeSet;

use crate::counter_state_issue::CounterStateIssueReason;
use crate::runtime_check_result::RuntimeCheckIssue;
use crate::runtime_item::RuntimeItem;

/// Instances own their complete receipts; admission neither seeds defaults nor clamps saves.
pub fn check(item: &RuntimeItem, catalog: &BTreeSet<String>) -> Vec<RuntimeCheckIssue> {
    let mut issues = Vec::new();
    for (uid, counter) in item.counters.iter().flat_map(|states| states.iter()) {
        let reason = if !catalog.contains(uid) {
            Some(CounterStateIssueReason::Unexpected)
        } else if !counter.is_valid() {
            Some(CounterStateIssueReason::Invalid)
        } else {
            None
        };
        if let Some(reason) = reason {
            issues.push(RuntimeCheckIssue::CounterState {
                item_id: item.id.clone(),
                counter_uid: uid.clone(),
                reason,
            });
        }
    }
    issues
}
