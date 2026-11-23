#pragma once

#include "condition/schema/scratch.hpp"

namespace neon {
class Config;
}

namespace serakki::condition {

/*
 * Reserves enough group stack for the deepest compiled Condition so the
 * Session can evaluate admitted programs without growing the stack.
 */
[[nodiscard]] Scratch prepare(const neon::Config &config);

}
