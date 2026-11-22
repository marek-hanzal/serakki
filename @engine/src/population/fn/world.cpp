#include "population/fn/world.hpp"

#include "config/config_types.hpp"
#include "runtime-index/schema/population.hpp"
#include "runtime-index/schema/population_count.hpp"
#include "runtime/schema/live_count.hpp"

#include <vector>

namespace serakki::population {

serakki::runtime::index::PopulationCount world(
    const serakki::runtime::index::Population &population,
    serakki::runtime::LiveCount item_count,
    const neon::Selector &selector
) noexcept {
    switch (selector.kind) {
    case neon::SelectorKind::any:
        return item_count;
    case neon::SelectorKind::item:
        return selector.target.found() ? population.by_item[selector.target.idx] : 0;
    case neon::SelectorKind::group:
        return selector.target.found() ? population.by_group[selector.target.idx] : 0;
    }
    return 0;
}

}
