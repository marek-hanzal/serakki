#pragma once

#include <cstddef>
#include <cstdint>
#include <limits>

namespace serakki::group {

    /*
     * Group memberships of one Item definition. The catalog is bounded by
     * this mask's width so every admitted Group index addresses a bit.
     */
    struct Membership {
        using Mask = std::uint64_t;
        static constexpr std::size_t kLimit = std::numeric_limits<Mask>::digits;

        /* Set bits identify the Group indices used by selectors and population. */
        Mask mask = 0;
    };

} // namespace serakki::group
