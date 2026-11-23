#pragma once

#include "slot/schema/slot.hpp"

#include <cstdint>

namespace neon {
struct MaterialReq;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::production::input {

/*
 * Counts eligible Items for one input up to its required quantity. The
 * readiness fast path uses this when there are no competing selectors.
 */
[[nodiscard]] std::uint64_t count(
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    const neon::MaterialReq &request
);

}
