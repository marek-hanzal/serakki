#pragma once

#include "definition/schema/index.hpp"

namespace serakki::condition {
    struct Catalog;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::artwork {

    struct Definition;

    /*
     * Compiles Artwork after the Item's Conditions are indexed. Every
     * alternative must refer to a Condition of that Item, and its position
     * is preserved for Material selection.
     */
    [[nodiscard]] Definition compile(
        skb3::value::Value authored,
        definition::Index owner_item,
        const condition::Catalog &conditions
    );

} // namespace serakki::artwork
