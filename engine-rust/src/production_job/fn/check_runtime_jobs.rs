use std::collections::{HashMap, HashSet};

use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::job_time_issue::JobTimeIssueReason;
use crate::runtime_check_result::RuntimeCheckIssue;

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// Paid work retains one live recipe owner. Duplicate IDs deliberately resolve the first
/// Job's times while reporting every duplicate occurrence, matching canonical diagnostics.
pub fn check(
    state: &CheckpointState,
    config: &GameConfig,
) -> Result<Vec<RuntimeCheckIssue>, EngineError> {
    let mut issues = Vec::new();
    let mut owners = HashMap::new();
    for item in &state.items {
        owners.entry(item.id.as_str()).or_insert(item);
    }
    let mut first_jobs = HashMap::new();
    let mut jobs_by_owner: Vec<(&str, Vec<String>)> = Vec::new();
    let mut owner_groups: HashMap<&str, usize> = HashMap::new();
    for job in &state.jobs {
        first_jobs.entry(job.id.as_str()).or_insert(job);
        if let Some(index) = owner_groups.get(job.owner_item_id.as_str()) {
            jobs_by_owner[*index].1.push(job.id.clone());
        } else {
            owner_groups.insert(job.owner_item_id.as_str(), jobs_by_owner.len());
            jobs_by_owner.push((&job.owner_item_id, vec![job.id.clone()]));
        }
    }
    let mut seen = HashSet::new();
    let mut owner_issues = Vec::new();
    let mut line_issues = Vec::new();
    let mut time_issues = Vec::new();
    for entry in &state.jobs {
        if !seen.insert(entry.id.as_str()) {
            issues.push(RuntimeCheckIssue::DuplicateJobId {
                job_id: entry.id.clone(),
            });
        }
        let job = first_jobs[entry.id.as_str()];
        let reason = if job.duration_ms > MAX_SAFE_INTEGER {
            Some(JobTimeIssueReason::InvalidDuration)
        } else if job.remaining_ms > MAX_SAFE_INTEGER {
            Some(JobTimeIssueReason::InvalidRemaining)
        } else if job.remaining_ms > job.duration_ms {
            Some(JobTimeIssueReason::RemainingExceedsDuration)
        } else {
            None
        };
        if let Some(reason) = reason {
            time_issues.push(RuntimeCheckIssue::JobTimeInvalid {
                job_id: job.id.clone(),
                duration_ms: job.duration_ms,
                remaining_ms: job.remaining_ms,
                reason,
            });
        }
        let Some(owner) = owners.get(entry.owner_item_id.as_str()) else {
            owner_issues.push(RuntimeCheckIssue::JobOwnerMissing {
                job_id: entry.id.clone(),
                owner_item_id: entry.owner_item_id.clone(),
            });
            continue;
        };
        let definition = config.items.get(&owner.item_uid).ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: None,
                    item_uid: Some(owner.item_uid.clone()),
                },
                format!("Item {} is missing.", owner.item_uid),
            )
        })?;
        if !definition.production.as_ref().is_some_and(|production| {
            production
                .lines
                .iter()
                .any(|line| line.uid == entry.production_uid)
        }) {
            line_issues.push(RuntimeCheckIssue::JobLineMissing {
                job_id: entry.id.clone(),
                owner_item_id: entry.owner_item_id.clone(),
                production_uid: entry.production_uid.clone(),
            });
        }
    }
    issues.extend(owner_issues);
    for (owner_item_id, job_ids) in jobs_by_owner {
        if job_ids.len() > 1 {
            issues.push(RuntimeCheckIssue::JobOwnerMultipleActive {
                owner_item_id: owner_item_id.to_owned(),
                job_ids,
            });
        }
    }
    issues.extend(line_issues);
    issues.extend(time_issues);
    Ok(issues)
}
