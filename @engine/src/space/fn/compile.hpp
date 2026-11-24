#pragma once

namespace serakki::atmosphere {
    struct Catalog;
}

namespace serakki::item {
    struct Catalog;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::space {

    struct Definition;

    /*
     * Fills a freshly registered Space definition with its admitted layout,
     * default Atmosphere and starting Items. Starting Items keep their authored
     * order so initialization and reset issue their identities in that order.
     */
    void compile(
        skb3::value::Value authored,
        Definition &definition,
        const item::Catalog &items,
        const atmosphere::Catalog &atmospheres
    );

} // namespace serakki::space
