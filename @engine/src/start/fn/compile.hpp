#pragma once

namespace serakki::space {
    struct Catalog;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::start {

    struct Definition;

    /*
     * Resolves the authored start against the registered Space catalog. The
     * clock must be valid, each initial Space must exist and occur once, and
     * Home must be in the list so execution can select it after initialization.
     */
    [[nodiscard]] Definition compile(skb3::value::Value authored, const space::Catalog &spaces);

} // namespace serakki::start
