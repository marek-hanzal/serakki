#include "board/fn/matches.hpp"

#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "location/schema/coordinate.hpp"
#include "selector/fn/matches.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <cstddef>
#include <span>
#include <vector>

namespace serakki::board {

    using serakki::config::Config;
    using serakki::location::Coordinate;
    using serakki::selector::Selector;
    using serakki::space::runtime::SpaceRuntime;

    bool matches(
        const SpaceRuntime &space,
        const Config &config,
        Coordinate x,
        Coordinate y,
        const Selector &selector
    ) noexcept {
        if (x >= space.width || y >= space.height) {
            return false;
        }
        const definition::Index definition_index = space.cell_defs[static_cast<std::size_t>(y) * space.width + x];
        return definition_index != definition::kNoIndex &&
               serakki::selector::matches(config.items.entries, definition_index, selector);
    }

} // namespace serakki::board
