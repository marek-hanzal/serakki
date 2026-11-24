#pragma once

#include <vector>

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::item {

    struct Authored;
    struct Catalog;

    /*
     * Claims all Item UIDs and assigns their slots in a fresh catalog before
     * other definitions bind references. Returned views borrow the Construct
     * document and line up with catalog entries for the later compilation phases.
     */
    [[nodiscard]] std::vector<Authored> declare(
        skb3::value::Value authored,
        Catalog &catalog,
        serakki::config::Builder &builder
    );

} // namespace serakki::item
