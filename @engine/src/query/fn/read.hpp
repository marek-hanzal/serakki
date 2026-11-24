#pragma once

#include "query/schema/reach.hpp"

namespace serakki::config {
    struct Config;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::query {

    struct Query;

    /*
     * Resolves the authored selector before reading its distance. The caller
     * decides whether the consuming rule can search all Spaces.
     */
    [[nodiscard]] Query read(skb3::value::Value authored, const config::Config &config, bool allow_world);

    /* Reads a standalone distance for callers that already bind their target. */
    [[nodiscard]] Reach read_reach(skb3::value::Value authored, bool allow_world);

} // namespace serakki::query
