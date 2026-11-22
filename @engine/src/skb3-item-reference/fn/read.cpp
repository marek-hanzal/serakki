#include "skb3-item-reference/fn/read.hpp"

#include "item-reference/schema/reference.hpp"
#include "board-location/schema/location.hpp"
#include "skb3-location/fn/read.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"

#include <cstdint>

namespace serakki::skb3::item::reference {

serakki::item::reference::Reference read(Reader &reader) noexcept {
    serakki::item::reference::Reference reference{};
    const std::uint8_t tag = reader::u8(reader);
    if (tag == 0U) {
        reference.exact = false;
        reference.item = reader::safe_int(reader, true);
        reference.definition = reader::uid(reader);
        reference.location = location::read(reader);
    } else if (tag == 1U) {
        reference.exact = true;
        reference.item = reader::safe_int(reader, true);
        reference.revision = reader::safe_int(reader, true);
    } else {
        reader::fail(reader);
    }
    return reference;
}

}
