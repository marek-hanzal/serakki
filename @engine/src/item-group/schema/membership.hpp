#pragma once

#include <cstddef>
#include <cstdint>
#include <limits>

namespace serakki::item::group {

/*
 * Group memberships of one Item definition. Config bounds the Group
 * catalog so every admitted Group index addresses a bit in the mask.
 */
struct Membership {
    using Mask = std::uint64_t;
    static constexpr std::size_t kLimit = std::numeric_limits<Mask>::digits;

    /* Set bits identify the Group indices used by selectors and population. */
    Mask mask = 0;
};

}
