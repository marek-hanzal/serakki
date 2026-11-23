#pragma once

#include "query/schema/reach.hpp"

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::query {

struct Query;

/*
 * Resolves the authored selector before reading its distance. The caller
 * decides whether the consuming rule can search all Spaces.
 */
[[nodiscard]] Query read(skb3::value::Value authored, const neon::ConfigBuilder &builder, bool allow_world);

/* Reads a standalone distance for callers that already bind their target. */
[[nodiscard]] Reach read_reach(skb3::value::Value authored, bool allow_world);

}
