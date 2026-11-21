#pragma once

#include "identity/schema/identity.hpp"
#include "random/service/random_service.hpp"
#include "world-state/schema/world_state.hpp"

#include <cstdint>

namespace serakki::checkpoint {

/**
 * Saved values needed to resume a Session. The readers check the metadata
 * and validate the gameplay state against the loaded Config. Session uses
 * the validated checkpoint to rebuild its World and resume its cursors.
 */
struct Checkpoint {
    /**
     * Captured Spaces, Items, Jobs and other gameplay values. Restore uses
     * these values and the loaded Config to rebuild the live World.
     */
    world::state::WorldState state;

    /**
     * Highest runtime identity issued at capture, including identities from
     * rolled-back commands. Restore resumes issuance above this cursor so
     * later instances and revisions receive fresh identities.
     */
    identity::Identity identity_cursor = 0;

    /**
     * Session commit sequence at capture. The restored Session numbers
     * subsequent committed changes from here to keep publications ordered
     * relative to the saved checkpoint.
     */
    std::uint64_t sequence = 0;

    /**
     * The four state words of the Session's xoshiro128** stream at capture.
     * Restoring these words resumes the exact draw sequence for Outcomes
     * and placement.
     */
    random::RandomService::Words random_words{};
};

}
