#pragma once

#include "condition/schema/result.hpp"
#include "definition/schema/index.hpp"

namespace serakki::condition {

    struct Context;
    struct Scratch;

    /*
     * Evaluates a Condition whose index was already bound to the author during
     * Config compilation. It reads the pinned context and can return the witness
     * for a blocking rule when the caller can display its hint.
     */
    [[nodiscard]] Result evaluate(
        definition::Index index,
        const Context &context,
        Scratch &scratch,
        bool explain = false
    );

} // namespace serakki::condition
