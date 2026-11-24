#pragma once

#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"

namespace serakki::definition {

    /*
     * Reports whether lookup bound the reference to a catalog entry. When it
     * did, callers can index that catalog directly with reference.index.
     */
    [[nodiscard]] constexpr bool found(const Reference &reference) noexcept {
        return reference.index != kNoIndex;
    }

} // namespace serakki::definition
