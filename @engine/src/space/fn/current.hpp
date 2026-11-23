#pragma once

#include "space/schema/current.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::space {

/*
 * Reads the selected Space at the Runtime's current position. Publication
 * compares reads taken on either side of a command's mutations.
 */
[[nodiscard]] Current current(const serakki::runtime::Runtime &runtime) noexcept;

}
