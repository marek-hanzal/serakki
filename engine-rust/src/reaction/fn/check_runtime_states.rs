use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::ItemDefinition;
use crate::reaction_state::ReactionStatus;
use crate::reaction_state_issue::ReactionStateIssueReason;
use crate::runtime_check_result::RuntimeCheckIssue;
use crate::runtime_item::RuntimeItem;

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

fn invalid_definition() -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        "The Item's Reaction definitions are invalid.",
    )
}

/// Activation receipts retain their exact authored UID and identity-owned sequence ceiling.
pub fn check(
    item: &RuntimeItem,
    definition: &ItemDefinition,
) -> Result<Vec<RuntimeCheckIssue>, EngineError> {
    let mut definitions = Vec::new();
    if let Some(source) = definition.source.get("reactions") {
        for reaction in source.as_array().ok_or_else(invalid_definition)? {
            definitions.push(reaction["uid"].as_str().ok_or_else(invalid_definition)?);
        }
    }
    let mut issues = Vec::new();
    for uid in &definitions {
        let reason = match item.reactions.as_ref().and_then(|states| states.get(*uid)) {
            None => Some(ReactionStateIssueReason::Missing),
            Some(receipt)
                if receipt.sequence > MAX_SAFE_INTEGER
                    || (receipt.status != ReactionStatus::Armed && receipt.sequence == 0)
                    || receipt.sequence > item.reaction_sequence.unwrap_or(0) =>
            {
                Some(ReactionStateIssueReason::Invalid)
            }
            Some(_) => None,
        };
        if let Some(reason) = reason {
            issues.push(RuntimeCheckIssue::ReactionState {
                item_id: item.id.clone(),
                reaction_uid: (*uid).to_owned(),
                reason,
            });
        }
    }
    for uid in item.reactions.iter().flat_map(|states| states.keys()) {
        if !definitions.contains(&uid.as_str()) {
            issues.push(RuntimeCheckIssue::ReactionState {
                item_id: item.id.clone(),
                reaction_uid: uid.clone(),
                reason: ReactionStateIssueReason::Unexpected,
            });
        }
    }
    Ok(issues)
}
