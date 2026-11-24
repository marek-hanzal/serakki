#pragma once

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-view/schema/actor.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <vector>

namespace serakki::board::view {

    /*
     * Renderable state of one observed Space. Actors use live Board order.
     * Atmosphere and its transition drive the same observation.
     */
    struct View {
        serakki::identity::Identity space = 0;
        serakki::uid::Uid space_uid = 0;
        serakki::uid::Uid atmosphere_uid = 0;
        std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition;
        std::vector<Actor> actors;
    };

} // namespace serakki::board::view
