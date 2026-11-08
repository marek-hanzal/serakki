use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::ItemDefinition;
use crate::runtime_check_result::RuntimeCheckIssue;
use crate::runtime_item::RuntimeItem;
use crate::schedule_issue::ScheduleIssueReason;

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

fn invalid_definition() -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        "The Item's Interval definitions are invalid.",
    )
}

/// Hydration admits exact saved phases, never fresh periods or a repaired UID set.
pub fn check(
    item: &RuntimeItem,
    definition: &ItemDefinition,
) -> Result<Vec<RuntimeCheckIssue>, EngineError> {
    let mut definitions = Vec::new();
    if let Some(source) = definition.source.get("interval") {
        for timer in source.as_array().ok_or_else(invalid_definition)? {
            definitions.push((
                timer["uid"].as_str().ok_or_else(invalid_definition)?,
                timer["intervalMs"]
                    .as_u64()
                    .ok_or_else(invalid_definition)?,
            ));
        }
    }
    let reason = match (&definitions[..], &item.schedule) {
        ([], None) => None,
        ([], Some(_)) => Some(ScheduleIssueReason::UnexpectedState),
        (_, None) => Some(ScheduleIssueReason::MissingState),
        (intervals, Some(saved)) => {
            let invalid = saved.len() != intervals.len()
                || intervals.iter().any(|(uid, interval_ms)| {
                    saved.get(*uid).is_none_or(|receipt| {
                        receipt.remaining_ms == 0
                            || receipt.remaining_ms > MAX_SAFE_INTEGER
                            || receipt.remaining_ms > *interval_ms
                            || receipt.pulse_sequence > MAX_SAFE_INTEGER
                    })
                });
            invalid.then_some(ScheduleIssueReason::InvalidPhase)
        }
    };
    Ok(reason
        .into_iter()
        .map(|reason| RuntimeCheckIssue::ItemSchedule {
            item_id: item.id.clone(),
            reason,
        })
        .collect())
}
