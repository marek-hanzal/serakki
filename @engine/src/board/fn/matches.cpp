#include "board/fn/matches.hpp"

#include "config/config.hpp"
#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"
#include "selector/fn/matches.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <cstddef>
#include <vector>

namespace serakki::board {

using neon::Config;
using neon::DefIdx;
using serakki::selector::Selector;
using serakki::location::Coordinate;
using serakki::space::runtime::SpaceRuntime;

bool matches(
    const SpaceRuntime &space, const Config &config, Coordinate x, Coordinate y, const Selector &selector
) noexcept {
    if (x >= space.width || y >= space.height) return false;
    const DefIdx definition_index = space.cell_defs[static_cast<std::size_t>(y) * space.width + x];
    return definition_index != neon::kNoDef &&
           serakki::selector::matches(config.items(), definition_index, selector);
}

}
