#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "location/schema/coordinate.hpp"
#include "location/schema/location.hpp"
#include "skb3-reader/fn/read.hpp"

namespace serakki {
    namespace skb3 {
        struct Reader;
    } // namespace skb3
} // namespace serakki

namespace serakki::board::location::skb3 {

    /*
     * Reads an exact runtime Board location. The Space identity is positive.
     * Coordinates are admitted against Board geometry by the operation.
     */
    [[nodiscard]] inline serakki::board::location::Location read(serakki::skb3::Reader &input) noexcept {
        const serakki::identity::Identity space = serakki::skb3::reader::safe_int(input, true);
        const serakki::location::Coordinate x = serakki::skb3::reader::safe_int(input, false);
        const serakki::location::Coordinate y = serakki::skb3::reader::safe_int(input, false);
        return {{x, y}, space};
    }

} // namespace serakki::board::location::skb3
