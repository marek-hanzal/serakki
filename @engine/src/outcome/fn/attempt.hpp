#pragma once

#include "outcome/outcome_types.hpp"

#include <cstdint>

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::random {
struct State;
}

namespace serakki::record {
struct Records;
}

namespace serakki::session {
struct Session;
}

namespace serakki::outcome::plan {
struct Context;
}

namespace serakki::outcome {

struct Scratch;

/*
 * Selects an Outcome from the context's pinned reads, then applies it with
 * one savepoint for Session and a matching mark for Records. A direct
 * Counter sequence can write to its verified Self without that savepoint.
 */
[[nodiscard]] neon::OutcomeStatus attempt(
    serakki::session::Session &session,
    serakki::record::Records &records,
    std::uint32_t program_idx,
    const serakki::outcome::plan::Context &context,
    serakki::random::State &random,
    Scratch &scratch,
    serakki::production::input::Scratch &inputs
);

}
