#pragma once

#include "kernel/types.hpp"

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::condition {

struct Catalog;
struct Program;

/*
 * Binds one Item's authored rule tree against the admitted definitions.
 * Appends instructions, operands and context checks to the Catalog and
 * returns the program that addresses those entries. Invalid rules or
 * references reject Construct before a Session can evaluate the program.
 */
[[nodiscard]] Program compile(
    skb3::value::Value authored, neon::DefIdx owner_item, Catalog &catalog, neon::ConfigBuilder &builder
);

}
