#pragma once

#include "definition/schema/index.hpp"

namespace serakki::config {
    struct Builder;
}

namespace serakki::outcome {
    struct Catalog;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::interval {

    struct Definitions;

    /*
     * Compiles one Item's authored Interval list after the catalog's Recipes
     * are available to Order. Claims UIDs globally, validates periods and
     * Outcomes, then assigns each compiled definition its deadline slot.
     */
    [[nodiscard]] Definitions compile(
        skb3::value::Value authored,
        definition::Index owner_item,
        outcome::Catalog &outcomes,
        serakki::config::Builder &builder
    );

} // namespace serakki::interval
