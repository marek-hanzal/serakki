#pragma once

#include "kernel/types.hpp"

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::interval {

struct Definitions;

/*
 * Compiles one Item's authored Interval list after the catalog's Recipes
 * are available to Order. Claims UIDs globally, validates periods and
 * Outcomes, then assigns each compiled definition its receipt slot.
 */
[[nodiscard]] Definitions compile(skb3::value::Value authored, neon::DefIdx owner_item, neon::ConfigBuilder &builder);

}
