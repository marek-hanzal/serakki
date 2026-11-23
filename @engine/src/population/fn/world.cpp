#include "population/fn/world.hpp"

#include "population/schema/population.hpp"
#include "population/schema/population_count.hpp"
#include "slot/schema/live_count.hpp"
#include "definition/schema/def_ref.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"

#include <vector>

namespace serakki::population {

serakki::population::PopulationCount world(
    const serakki::population::Population &population,
    serakki::slot::LiveCount item_count,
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
