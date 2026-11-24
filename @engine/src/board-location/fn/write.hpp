#pragma once

#include "board-location/schema/location.hpp"
#include "skb3-writer/fn/write.hpp"

namespace serakki {
    namespace skb3 {
        struct Writer;
    } // namespace skb3
} // namespace serakki

namespace serakki::board::location::skb3 {

    /*
     * Writes the space and its local coordinates together so a host can
     * resolve the cell against the correct Board.
     */
    inline void write(serakki::skb3::Writer &output, serakki::board::location::Location location) {
        serakki::skb3::writer::varint(output, location.space);
        serakki::skb3::writer::varint(output, location.x);
        serakki::skb3::writer::varint(output, location.y);
    }

} // namespace serakki::board::location::skb3
