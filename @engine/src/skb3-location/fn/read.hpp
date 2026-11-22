#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "location/schema/coordinate.hpp"
#include "skb3-reader/fn/read.hpp"
#include "location/schema/location.hpp"

namespace serakki {
namespace skb3 {
struct Reader;
}  // namespace skb3
}  // namespace serakki

namespace serakki::skb3::location {

/*
 * Reads an exact runtime Board location. The Space identity is positive.
 * Coordinates are admitted against Board geometry by the operation.
 */
[[nodiscard]] inline serakki::board::location::Location read(Reader &input) noexcept {
    const serakki::identity::Identity space = reader::safe_int(input, true);
    const serakki::location::Coordinate x = reader::safe_int(input, false);
    const serakki::location::Coordinate y = reader::safe_int(input, false);
    return {{x, y}, space};
}

}
