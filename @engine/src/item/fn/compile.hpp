#pragma once

namespace serakki::config {
    struct Builder;
}

namespace serakki::recipe {
    struct Catalog;
}

namespace serakki::item {

    struct Authored;
    struct Definition;

    /*
     * Compiles the Item's presentation and static data once Conditions are ready.
     * Registers every Recipe in authored order before the Outcome pass binds Orders.
     */
    void compile(
        const Authored &authored,
        Definition &definition,
        recipe::Catalog &recipes,
        serakki::config::Builder &builder
    );

} // namespace serakki::item
