#pragma once

#include <cstdint>

namespace serakki::query {

    /*
     * Search scope relative to the reference cell. Local distances count the
     * larger of the two axis offsets on that Board. World reaches other Spaces.
     */
    enum class Reach : std::uint8_t {
        /* "any" covers the entire Board. */
        board,
        /* "self" covers the origin cell. */
        self,
        /* "close" covers distance one. */
        adjacent,
        /* "near-close" covers distances one and two. */
        adjacent_or_two,
        /* "near" covers exactly distance two. */
        two,
        /* "far" covers every other cell on the Board. */
        away,
        /* "spaces" covers all initialized Spaces. */
        world,
    };

} // namespace serakki::query
