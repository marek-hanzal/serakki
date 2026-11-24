#include "population/fn/world.hpp"

#include "definition/fn/found.hpp"
#include "definition/schema/reference.hpp"
#include "population/schema/population.hpp"
#include "population/schema/population_count.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "slot/schema/live_count.hpp"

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
            return definition::found(selector.target) ? population.by_item[selector.target.index] : 0;
        case serakki::selector::Kind::group:
            return definition::found(selector.target) ? population.by_group[selector.target.index] : 0;
        }
        return 0;
    }

} // namespace serakki::population
