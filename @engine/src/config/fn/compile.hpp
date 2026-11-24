#pragma once

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::config {

    struct Config;

    /*
     * Compiles the authored project during SKB3 Construct. Registers definition
     * UIDs before compiling the references that use them. The returned Config
     * owns its catalogs and can outlive the authored tree.
     */
    [[nodiscard]] Config compile(skb3::value::Value authored);

} // namespace serakki::config
