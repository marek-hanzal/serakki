#pragma once

namespace serakki::config {
    struct Builder;
}

namespace serakki::recipe {
    struct Catalog;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::item {

    struct Definition;

    /*
     * Compiles the Item's presentation and static data once Conditions are ready.
     * Registers every Recipe in authored order before the Outcome pass binds Orders.
     */
    void compile(
        skb3::value::Value authored,
        Definition &definition,
        recipe::Catalog &recipes,
        serakki::config::Builder &builder
    );

} // namespace serakki::item
