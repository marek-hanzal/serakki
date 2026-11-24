#include "skb3-command/fn/read_origin.hpp"

#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"

#include <cstdint>

namespace serakki::skb3::command {

    Origin read_origin(Reader &reader) noexcept {
        const std::uint8_t tag = reader::u8(reader);
        switch (tag) {
        case 0:
            return Origin::tool;
        case 1:
            return Origin::board_bare;
        case 2:
            (void)reader::safe_int(reader, false); // boardEpoch
            return Origin::board_ui;
        case 3:
            (void)reader::safe_int(reader, false); // watchId
            return Origin::detail_ui;
        default:
            reader::fail(reader);
            return Origin::tool;
        }
    }

} // namespace serakki::skb3::command
