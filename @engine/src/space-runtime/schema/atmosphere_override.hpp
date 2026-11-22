#pragma once

#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"
#include <cstdint>

namespace serakki::space::runtime {

/*
 * A Space's live override of its configured Atmosphere. The target is
 * a compiled definition index. A nonzero source UID keeps the previous
 * Atmosphere available for blending until the World advances the full duration.
 */
struct AtmosphereOverride {
    bool present = false;
    neon::DefIdx target_idx = neon::kNoDef;
    serakki::uid::Uid from_uid = 0;
    std::uint32_t duration_ms = 0;
    std::uint32_t elapsed_ms = 0;
};

}
