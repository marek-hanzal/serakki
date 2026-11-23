#pragma once

#include "presentation/schema/delta.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::presentation {

struct Command;
struct Scratch;
struct State;

/*
 * Reads the settled Runtime inside the savepoint and prepares the visible
 * changes. Counter limits and the pending fact budget are resolved before
 * Session commits and publishes the delta.
 */
[[nodiscard]] Delta prepare(
    const State &state, const serakki::runtime::Runtime &runtime, const Command &command, Scratch &scratch
);

}
