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
    let definitions = if let Some(source) = definition.source.get("interval") {
        source.as_array().ok_or_else(invalid_definition)?.as_slice()
    } else {
        &[]
    };
    let mut invalid_phase = item
        .schedule
        .as_ref()
        .is_some_and(|saved| saved.len() != definitions.len());
    for timer in definitions {
        // Every definition must be admitted even after a missing state or invalid phase
        // has decided the eventual issue; malformed later fields still take precedence.
        let uid = timer["uid"].as_str().ok_or_else(invalid_definition)?;
        let interval_ms = timer["intervalMs"]
            .as_u64()
            .ok_or_else(invalid_definition)?;
        if !invalid_phase && let Some(saved) = &item.schedule {
            invalid_phase = saved.get(uid).is_none_or(|receipt| {
                receipt.remaining_ms == 0
                    || receipt.remaining_ms > MAX_SAFE_INTEGER
                    || receipt.remaining_ms > interval_ms
                    || receipt.pulse_sequence > MAX_SAFE_INTEGER
            });
        }
    }
    let reason = match (definitions, &item.schedule) {
        ([], None) => None,
        ([], Some(_)) => Some(ScheduleIssueReason::UnexpectedState),
        (_, None) => Some(ScheduleIssueReason::MissingState),
        (_, Some(_)) => invalid_phase.then_some(ScheduleIssueReason::InvalidPhase),
    };
    Ok(reason
        .into_iter()
        .map(|reason| RuntimeCheckIssue::ItemSchedule {
            item_id: item.id.clone(),
            reason,
        })
        .collect())
}
