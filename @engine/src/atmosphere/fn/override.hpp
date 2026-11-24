#pragma once

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "identity/schema/identity.hpp"
#include "definition/schema/index.hpp"
#include <optional>
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::session {
struct Session;
}

namespace serakki::atmosphere {

/* Journals the presence of the Space override map included in a checkpoint. */
void set_map(serakki::session::Session &session, bool present);

/* Installs an admitted override and maintains the ordered override and blend lists. */
void install(
    serakki::session::Session &session,
    serakki::slot::Slot space_slot,
    definition::Index target_idx,
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition
);

/* Selects an override and captures the logical source when a timed blend begins. */
void select(
    serakki::session::Session &session,
    serakki::identity::Identity space_id,
    serakki::uid::Uid target_uid,
    serakki::time::Milliseconds duration_ms
);

/* Removes the override before reset or retirement. */
void clear(serakki::session::Session &session, serakki::slot::Slot space_slot);

/* Advances active blends for eligible Spaces after the Interval phase. */
void advance(serakki::session::Session &session, serakki::identity::Identity step_cutoff);

}
