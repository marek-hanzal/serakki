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

namespace serakki::recipe {

struct Recipe;

/*
 * Compiles one authored Production line after its Item's Conditions are
 * available. Claims the line's UID in the shared builder and binds
 * the gates, material selectors and completion Outcome.
 */
[[nodiscard]] Recipe compile(
    skb3::value::Value line,
    definition::Index owner_item,
    outcome::Catalog &outcomes,
    serakki::config::Builder &builder
);

}
