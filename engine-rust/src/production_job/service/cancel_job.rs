use std::rc::Rc;

use crate::engine_error::EngineError;
use crate::game_event::{EngineFact, GameEvent, JobEvent};
use crate::game_runtime::RuntimeDraft;

pub enum Cancellation {
    Cancelled,
    Stale,
}

/// Cancelling one exact paid Job changes no inputs, owner revision or replacement work.
pub fn cancel(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    job_id: &str,
) -> Result<Cancellation, EngineError> {
    let Some(index) = draft
        .state
        .jobs
        .iter()
        .position(|job| job.id == job_id && job.owner_item_id == owner_id)
    else {
        return Ok(Cancellation::Stale);
    };
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .expect("A canonical paid Job retains its exact live owner");
    owner.assert_available()?;
    let job = Rc::make_mut(&mut draft.state.jobs).remove(index);
    draft.facts.push(EngineFact::Event(GameEvent::JobAborted {
        job: JobEvent {
            space: owner.location.space.clone(),
            job_id: job.id.clone(),
            owner_item_id: owner.id.clone(),
            item_uid: owner.item_uid.clone(),
            production_uid: job.production_uid.clone(),
        },
        reason: "player-cancelled".to_owned(),
    }));
    Ok(Cancellation::Cancelled)
}
