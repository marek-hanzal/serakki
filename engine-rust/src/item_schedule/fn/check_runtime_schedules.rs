use crate::engine_error::EngineError;
use crate::game_config::ItemDefinition;
use crate::runtime_check_result::RuntimeCheckIssue;
use crate::runtime_item::RuntimeItem;
use crate::schedule_issue::ScheduleIssueReason;

pub fn check(
    item: &RuntimeItem,
    definition: &ItemDefinition,
) -> Result<Vec<RuntimeCheckIssue>, EngineError> {
    let definitions = definition.intervals.as_slice();
    let reason = match (definitions, &item.schedule) {
        ([], None) => None,
        ([], Some(_)) => Some(ScheduleIssueReason::UnexpectedState),
        (_, None) => Some(ScheduleIssueReason::MissingState),
        (_, Some(saved)) => (saved.len() != definitions.len()
            || definitions.iter().any(|timer| {
                saved.get(&timer.uid).is_none_or(|receipt| {
                    receipt.remaining_ms == 0 || receipt.remaining_ms > timer.interval_ms
                })
            }))
        .then_some(ScheduleIssueReason::InvalidPhase),
    };
    Ok(reason
        .into_iter()
        .map(|reason| RuntimeCheckIssue::ItemSchedule {
            item_id: item.id,
            reason,
        })
        .collect())
}
