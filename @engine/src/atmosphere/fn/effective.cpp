#include "atmosphere/fn/effective.hpp"

#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"

#include <vector>

namespace serakki::atmosphere {

    definition::Reference effective(
        const serakki::space::runtime::SpaceRuntime &space,
        const serakki::config::Config &config
    ) noexcept {
        if (space.atmosphere.present) {
            return {config.atmospheres.entries[space.atmosphere.target_idx].uid, space.atmosphere.target_idx};
        }
        return config.spaces.entries[space.active_def].atmosphere;
    }

} // namespace serakki::atmosphere
