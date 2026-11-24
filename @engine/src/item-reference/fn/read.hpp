#pragma once

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::item::reference {
    struct Reference;
}

namespace serakki::item::reference::skb3 {

    /*
     * Reads an exact or Board Item reference. The caller resolves it against
     * the live Item only after the enclosing wire request is admitted.
     */
    serakki::item::reference::Reference read(serakki::skb3::Reader &reader) noexcept;

} // namespace serakki::item::reference::skb3
