use crate::counter::CounterDefinition;
use crate::counter_state_issue::CounterStateIssueReason;
use crate::runtime_check_result::RuntimeCheckIssue;
use crate::runtime_item::RuntimeItem;

/// Saved values belong to this exact Item definition; admission never seeds or clamps them.
pub fn check(item: &RuntimeItem, definitions: &[CounterDefinition]) -> Vec<RuntimeCheckIssue> {
    let mut issues = Vec::new();
    for counter in definitions {
        let reason = match item
            .counters
            .as_ref()
            .and_then(|states| states.get(&counter.uid))
        {
            None => Some(CounterStateIssueReason::Missing),
            Some(receipt)
                if counter
                    .min
                    .is_some_and(|min| receipt.value.hundredths() < min.hundredths())
                    || counter
                        .max
                        .is_some_and(|max| receipt.value.hundredths() > max.hundredths()) =>
            {
                Some(CounterStateIssueReason::Invalid)
            }
            Some(_) => None,
        };
        if let Some(reason) = reason {
            issues.push(RuntimeCheckIssue::CounterState {
                item_id: item.id.clone(),
                counter_uid: counter.uid.clone(),
                reason,
            });
        }
    }
    for uid in item.counters.iter().flat_map(|states| states.keys()) {
        if !definitions.iter().any(|counter| counter.uid == *uid) {
            issues.push(RuntimeCheckIssue::CounterState {
                item_id: item.id.clone(),
                counter_uid: uid.clone(),
                reason: CounterStateIssueReason::Unexpected,
            });
        }
    }
    issues
}
