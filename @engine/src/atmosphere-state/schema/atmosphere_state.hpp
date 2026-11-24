#pragma once

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <optional>

namespace serakki::atmosphere::state {

    /**
     * State of an Atmosphere selection for one initialized Space. Its active
     * definition supplies the default environment. Gameplay can override it for
     * this instance by selecting an authored Atmosphere with its own lighting,
     * background and time-of-day phases.
     *
     * Checkpoints store that selection by Space identity. During restore,
     * session::restore resolves the Space and the selected Atmosphere and reinstalls
     * any unfinished visual blend. Each instance keeps its own override across
     * navigation. Reset clears it and returns the Space to its definition's default.
     */
    struct AtmosphereState {
        /**
         * Session identity of the Space receiving the override. Two Inventories
         * of the same Space definition can therefore have different selections.
         */
        identity::Identity space_id = 0;

        /**
         * UID of the selected Atmosphere definition. Gameplay uses its phases
         * immediately. For rendering, it is the destination of the visual blend.
         */
        serakki::uid::Uid target_uid = 0;

        /**
         * Progress of an unfinished visual blend toward target_uid. An immediate
         * switch or a completed blend stores just the selected Atmosphere.
         */
        std::optional<AtmosphereTransitionState> transition;
    };

} // namespace serakki::atmosphere::state
