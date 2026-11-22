#pragma once

#include "board-location/schema/location.hpp"
#include "skb3-writer/fn/write.hpp"

namespace serakki {
namespace skb3 {
struct Writer;
}  // namespace skb3
}  // namespace serakki

namespace serakki::skb3::location {

/*
 * Writes the space and its local coordinates together so a host can
 * resolve the cell against the correct Board.
 */
inline void write(Writer &output, serakki::board::location::Location location) {
    writer::varint(output, location.space);
    writer::varint(output, location.x);
    writer::varint(output, location.y);
}

}
