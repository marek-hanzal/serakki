#pragma once

#include "definition/schema/index.hpp"

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::condition {

    struct Catalog;

    /*
     * Compiles one Item's Conditions in authored order. Registers their UIDs
     * and appends the programs and their tables before other definitions bind
     * gates to them. An invalid rule, reference or duplicate Condition UID
     * aborts Construct, which owns the in-progress Catalog.
     */
    void compile(
        skb3::value::Value conditions,
        definition::Index owner_item,
        Catalog &catalog,
        serakki::config::Builder &builder
    );

} // namespace serakki::condition
