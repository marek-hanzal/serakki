#pragma once

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::item::reference {
struct Reference;
}

namespace serakki::skb3::item::reference {

/*
 * Reads an exact or Board Item reference. The caller resolves it against
 * the live Item only after the enclosing wire request is admitted.
 */
serakki::item::reference::Reference read(Reader &reader) noexcept;

}
