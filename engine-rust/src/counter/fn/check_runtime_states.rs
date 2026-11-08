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
        } else if (counter.min.is_none() && counter.max.is_none())
            || counter
                .min
                .zip(counter.max)
                .is_some_and(|(min, max)| min.hundredths() > max.hundredths())
            || counter
                .min
                .is_some_and(|min| counter.value.hundredths() < min.hundredths())
            || counter
                .max
                .is_some_and(|max| counter.value.hundredths() > max.hundredths())
        {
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
