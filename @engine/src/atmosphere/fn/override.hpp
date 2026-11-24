#pragma once

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include <optional>

#include <cstdint>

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

    /*
     * Selects the compiled target for a live Space and captures the logical
     * source when the admitted duration starts a timed blend.
     */
    void select(
        serakki::session::Session &session,
        serakki::slot::Slot space_slot,
        definition::Index target_idx,
        std::uint32_t duration_ms
    );

    /* Removes the override before reset or retirement. */
    void clear(serakki::session::Session &session, serakki::slot::Slot space_slot);

    /* Advances active blends for eligible Spaces after the Interval phase. */
    void advance(serakki::session::Session &session, serakki::identity::Identity step_cutoff);

} // namespace serakki::atmosphere
