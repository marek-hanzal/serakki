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

struct Catalog;

/* The authoring owner determines when an invalid operand can be rejected. */
enum class Source : std::uint8_t { production, interval, interaction };

/*
 * Compiles an authored Outcome into the Catalog and returns its program
 * index. Interval references must resolve during Construct. Recipe and
 * Contact execution can defer faults until a selected operand is read.
 */
[[nodiscard]] ProgramIndex compile(
    skb3::value::Value authored,
    Source source,
    definition::Index owner_item,
    Catalog &catalog,
    const config::Config &config
);

}
