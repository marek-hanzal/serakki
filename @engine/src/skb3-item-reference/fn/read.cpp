#include "skb3-item-reference/fn/read.hpp"
#include "skb3/service/reader.hpp"
#include "item-reference/schema/reference.hpp"
#include "board-location/schema/location.hpp"

#include <cstdint>

namespace serakki::skb3::item::reference {

serakki::item::reference::Reference read(Reader &reader) noexcept {
    serakki::item::reference::Reference reference{};
    const std::uint8_t tag = reader.u8();
    if (tag == 0U) {
        reference.exact = false;
        reference.item = reader.safe_int(true);
        reference.definition = reader.uid();
        reference.location = reader.read_loc();
    } else if (tag == 1U) {
        reference.exact = true;
        reference.item = reader.safe_int(true);
        reference.revision = reader.safe_int(true);
    } else {
        reader.fail();
    }
    return reference;
}

}
