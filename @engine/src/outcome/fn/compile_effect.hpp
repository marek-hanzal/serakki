#pragma once

#include "definition/schema/index.hpp"

#include <cstdint>

namespace serakki::config {
    struct Config;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::outcome {

    enum class Source : std::uint8_t;
    struct Effect;

    /*
     * Admits one authored leaf and binds its gate and operation arguments.
     * Source checks which operations can use the context supplied by the caller.
     */
    [[nodiscard]] Effect compile_effect(
        skb3::value::Value authored,
        Source source,
        definition::Index owner_item,
        const config::Config &config
    );

} // namespace serakki::outcome
