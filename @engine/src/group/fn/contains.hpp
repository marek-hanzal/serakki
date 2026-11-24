#pragma once

#include "definition/schema/index.hpp"
#include "group/schema/membership.hpp"

namespace serakki::group {

    /*
     * Tests one Group membership. The index is resolved against the same
     * admitted Group catalog that supplied the bits in membership.
     */
    [[nodiscard]] inline bool contains(Membership membership, definition::Index index) noexcept {
        return (membership.mask & (Membership::Mask{1} << index)) != 0;
    }

} // namespace serakki::group
