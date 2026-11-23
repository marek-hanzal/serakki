#include "population/fn/world.hpp"

#include "runtime-index/schema/population.hpp"
#include "runtime-index/schema/population_count.hpp"
#include "runtime/schema/live_count.hpp"
#include "definition/schema/def_ref.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"

#include <vector>

namespace serakki::population {

serakki::runtime::index::PopulationCount world(
    const serakki::runtime::index::Population &population,
    serakki::runtime::LiveCount item_count,
    const serakki::selector::Selector &selector
) noexcept {
    switch (selector.kind) {
    case serakki::selector::Kind::any:
        return item_count;
    case serakki::selector::Kind::item:
        return selector.target.found() ? population.by_item[selector.target.idx] : 0;
    case serakki::selector::Kind::group:
        return selector.target.found() ? population.by_group[selector.target.idx] : 0;
    }
    return 0;
}

}
