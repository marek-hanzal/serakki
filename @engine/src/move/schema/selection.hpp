#pragma once

#include "config/config_types.hpp"
#include "identity/schema/identity.hpp"

#include <optional>

namespace serakki::move {

/*
 * Move intent captured during Outcome planning. Execution resolves this
 * Self and selects one step against the live Board when its turn comes.
 */
struct Selection {
    /*
     * Exact Self that should take a step when the Outcome is applied.
     */
    serakki::identity::Identity owner_id = 0;

    /*
     * Expected Self definition, used to match the live Item and record its UID.
     */
    neon::DefRef owner_def{};

    /*
     * Selector for a target on the same Board. Omission selects Wander.
     */
    std::optional<neon::Selector> target;
};

}
