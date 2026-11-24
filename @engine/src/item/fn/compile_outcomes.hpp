#pragma once

namespace serakki::config {
    struct Builder;
}

namespace serakki::outcome {
    struct Catalog;
}

namespace serakki::recipe {
    struct Catalog;
}

namespace serakki::item {

    struct Authored;
    struct Definition;

    /*
     * Compiles this Item's Recipe and contact Outcomes after every Item has
     * registered its Recipes. A line can Order a later line or another Item.
     */
    void compile_outcomes(
        const Authored &authored,
        Definition &definition,
        recipe::Catalog &recipes,
        outcome::Catalog &outcomes,
        config::Builder &builder
    );

} // namespace serakki::item
