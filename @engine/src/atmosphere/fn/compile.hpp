#pragma once

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::atmosphere {

    struct Catalog;

    /*
     * Compiles the project's Atmospheres before Space defaults and Conditions
     * bind references. Claims definition and phase UIDs in authored order.
     * Phases with the same start keep their authored order within a definition.
     */
    [[nodiscard]] Catalog compile(skb3::value::Value authored, serakki::config::Builder &builder);

} // namespace serakki::atmosphere
