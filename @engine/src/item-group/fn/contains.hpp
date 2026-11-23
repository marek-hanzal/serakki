#pragma once

#include "item-group/schema/membership.hpp"
#include "kernel/types.hpp"

namespace serakki::item::group {

/*
 * Tests one Group membership. The index is resolved against the same
 * admitted Group catalog that supplied the bits in membership.
 */
[[nodiscard]] inline bool contains(Membership membership, neon::DefIdx index) noexcept {
    return (membership.mask & (Membership::Mask{1} << index)) != 0;
}

}
