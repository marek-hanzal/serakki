#pragma once

#include <vector>

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::space {

    struct Catalog;

    /*
     * Claims all Space UIDs and assigns their slots in a fresh catalog before
     * Start resolves its Space references. Returned views borrow the Construct
     * document and line up with catalog entries for layout compilation.
     */
    [[nodiscard]] std::vector<skb3::value::Value> declare(
        skb3::value::Value authored,
        Catalog &catalog,
        serakki::config::Builder &builder
    );

} // namespace serakki::space
