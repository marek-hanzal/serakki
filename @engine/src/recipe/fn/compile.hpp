#pragma once

#include "kernel/types.hpp"

namespace neon {
struct ConfigBuilder;
}

namespace serakki::outcome {
struct Catalog;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::recipe {

struct Recipe;

/*
 * Compiles one authored Production line after its Item's Conditions are
 * available. Registers the line's UID with the shared builder and binds
 * the gates, material selectors and completion Outcome.
 */
[[nodiscard]] Recipe compile(
    skb3::value::Value line,
    neon::DefIdx owner_item,
    outcome::Catalog &outcomes,
    neon::ConfigBuilder &builder
);

}
