#pragma once

#include "identity/schema/identity.hpp"

#include <boost/describe.hpp>
#include <cstdint>

namespace serakki::inline next {
    struct Position {
        std::uint32_t x = 0, y = 0;
        friend bool operator==(const Position &, const Position &) = default;
    };
    BOOST_DESCRIBE_STRUCT(Position, (), (x, y))

    // One cell of one Space instance.
    struct Location {
        Identity space = 0;
        Position position;
        friend bool operator==(const Location &, const Location &) = default;
    };
    BOOST_DESCRIBE_STRUCT(Location, (), (space, position))
} // namespace serakki::inline next
