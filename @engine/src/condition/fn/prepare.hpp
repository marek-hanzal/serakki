#pragma once

#include "condition/schema/scratch.hpp"

namespace serakki::config {
    struct Config;
}

namespace serakki::condition {

    /*
     * Reserves enough group stack for the deepest compiled Condition so the
     * Session can evaluate admitted programs without growing the stack.
     */
    [[nodiscard]] Scratch prepare(const serakki::config::Config &config);

} // namespace serakki::condition
