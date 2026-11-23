#pragma once

#include "identity/schema/identity.hpp"
#include "job/schema/jobs.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::job {

/*
 * Resolves the identity of an active run to its current slot.
 * An absent or retired identity returns kNoSlot.
 */
[[nodiscard]] inline slot::Slot find(const Jobs &jobs, identity::Identity job_id) noexcept {
    const auto *found_slot = jobs.by_id.find(job_id);
    return found_slot ? *found_slot : neon::kNoSlot;
}

}
