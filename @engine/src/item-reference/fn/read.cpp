#include "item-reference/fn/read.hpp"

#include "board-location/fn/read.hpp"
#include "board-location/schema/location.hpp"
#include "item-reference/schema/reference.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"

#include <cstdint>

namespace serakki::item::reference::skb3 {

    namespace wire = serakki::skb3;

    serakki::item::reference::Reference read(serakki::skb3::Reader &reader) noexcept {
        serakki::item::reference::Reference reference{};
        const std::uint8_t tag = wire::reader::u8(reader);
        if (tag == 0U) {
            reference.exact = false;
            reference.item = wire::reader::safe_int(reader, true);
            reference.definition = wire::reader::uid(reader);
            reference.location = serakki::board::location::skb3::read(reader);
        } else if (tag == 1U) {
            reference.exact = true;
            reference.item = wire::reader::safe_int(reader, true);
            reference.revision = wire::reader::safe_int(reader, true);
        } else {
            wire::reader::fail(reader);
        }
        return reference;
    }

} // namespace serakki::item::reference::skb3
