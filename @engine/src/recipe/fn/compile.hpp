#pragma once

#include "definition/schema/index.hpp"

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::recipe {

    struct Recipe;

    /*
     * Compiles one authored Production line after its Item's Conditions are
     * available. Claims the UID and binds gates and material selectors.
     * The completed Recipe catalog then supplies references for Outcomes.
     */
    [[nodiscard]] Recipe compile(
        skb3::value::Value line,
        definition::Index owner_item,
        serakki::config::Builder &builder
    );

} // namespace serakki::recipe
