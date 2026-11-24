#pragma once

#include "definition/schema/index.hpp"
#include "outcome/schema/program_index.hpp"

#include <cstdint>

namespace serakki::config {
    struct Config;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::outcome {

    enum class Source : std::uint8_t;
    struct Catalog;

    /*
     * Admits every branch and effect of one authored Outcome during Construct.
     * The complete definition catalogs supply indices before any live condition
     * or draw can select a branch. An Interval record prefixes the plan with its UID and period.
     */
    [[nodiscard]] ProgramIndex compile(
        skb3::value::Value authored,
        Source source,
        definition::Index owner_item,
        Catalog &catalog,
        const config::Config &config,
        std::uint32_t prefix = 0
    );

} // namespace serakki::outcome
