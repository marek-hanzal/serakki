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
    struct Authored;
    struct Catalog;

    /*
     * Admits every branch and effect of one authored Outcome during Construct.
     * The complete definition catalogs supply indices before any live condition
     * or draw can select a branch.
     */
    [[nodiscard]] ProgramIndex compile(
        skb3::value::Value authored,
        Source source,
        definition::Index owner_item,
        Catalog &catalog,
        const config::Config &config
    );

    /* Compiles Outcome fields already unpacked as part of an Interval row. */
    [[nodiscard]] ProgramIndex compile(
        const Authored &authored,
        Source source,
        definition::Index owner_item,
        Catalog &catalog,
        const config::Config &config
    );

} // namespace serakki::outcome
