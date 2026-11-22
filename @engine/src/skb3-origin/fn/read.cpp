#include "skb3-origin/fn/read.hpp"

#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"

#include <cstdint>

namespace serakki::skb3::origin {

Kind read(Reader &reader) noexcept {
    const std::uint8_t tag = reader::u8(reader);
    switch (tag) {
    case 0: return Kind::tool;
    case 1: return Kind::board_bare;
    case 2:
        (void)reader::safe_int(reader, false); // boardEpoch
        return Kind::board_ui;
    case 3:
        (void)reader::safe_int(reader, false); // watchId
        return Kind::detail_ui;
    default:
        reader::fail(reader);
        return Kind::tool;
    }
}

}
