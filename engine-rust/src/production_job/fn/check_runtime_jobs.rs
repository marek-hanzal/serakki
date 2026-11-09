use std::collections::{HashMap, HashSet};

use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::ItemPopulation;
use crate::job_time_issue::JobTimeIssueReason;
use crate::runtime_check_result::RuntimeCheckIssue;

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

struct OwnerJobs<'a> {
    owner_item_id: &'a str,
    first_job_id: &'a str,
    additional_job_ids: Option<Vec<&'a str>>,
}

/// Paid work retains one live recipe owner. Duplicate IDs deliberately resolve the first
/// Job's times while reporting every duplicate occurrence, matching canonical diagnostics.
pub fn check(
    state: &CheckpointState,
    config: &GameConfig,
) -> Result<Vec<RuntimeCheckIssue>, EngineError> {
    check_with_population(state, config, None)
}

/// Prepared topology belongs to these exact Items and only resolves live owner slots.
/// Every Job invariant still runs; callers without topology retain the complete fallback.
pub(crate) fn check_with_population(
    state: &CheckpointState,
    config: &GameConfig,
    population: Option<&ItemPopulation>,
) -> Result<Vec<RuntimeCheckIssue>, EngineError> {
    if state.jobs.is_empty() {
        return Ok(Vec::new());
    }
    let mut issues = Vec::new();
    let mut owners = HashMap::new();
    if population.is_none() {
        for item in state.items.iter() {
            owners.entry(item.id.as_str()).or_insert(item);
        }
    }
    let mut first_jobs = HashMap::new();
    let mut jobs_by_owner: Vec<OwnerJobs<'_>> = Vec::new();
    let mut owner_groups: HashMap<&str, usize> = HashMap::new();
    for job in state.jobs.iter() {
        first_jobs.entry(job.id.as_str()).or_insert(job);
        if let Some(index) = owner_groups.get(job.owner_item_id.as_str()) {
            jobs_by_owner[*index]
                .additional_job_ids
                .get_or_insert_default()
                .push(job.id.as_str());
        } else {
            owner_groups.insert(job.owner_item_id.as_str(), jobs_by_owner.len());
            jobs_by_owner.push(OwnerJobs {
                owner_item_id: &job.owner_item_id,
                first_job_id: &job.id,
                additional_job_ids: None,
            });
        }
    }
    let mut seen = HashSet::new();
    let mut owner_issues = Vec::new();
    let mut line_issues = Vec::new();
    let mut time_issues = Vec::new();
    for entry in state.jobs.iter() {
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
        let owner = match population {
            Some(population) => population
                .find_slot(&state.items, &entry.owner_item_id, None)
                .map(|ordinal| &state.items[ordinal]),
            None => owners.get(entry.owner_item_id.as_str()).copied(),
        };
        let Some(owner) = owner else {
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
    for group in jobs_by_owner {
        if let Some(additional_job_ids) = group.additional_job_ids {
            issues.push(RuntimeCheckIssue::JobOwnerMultipleActive {
                owner_item_id: group.owner_item_id.to_owned(),
                job_ids: std::iter::once(group.first_job_id)
                    .chain(additional_job_ids)
                    .map(str::to_owned)
                    .collect(),
            });
        }
    }
    issues.extend(line_issues);
    issues.extend(time_issues);
    Ok(issues)
}
