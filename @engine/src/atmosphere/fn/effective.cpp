#include "atmosphere/fn/effective.hpp"

#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "config/config.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "definition/schema/def_ref.hpp"
#include "space/schema/definition.hpp"

#include <vector>

namespace serakki::atmosphere {

neon::DefRef effective(const serakki::space::runtime::SpaceRuntime &space, const neon::Config &config) noexcept {
    if (space.atmosphere.present) {
        return {config.atmospheres().entries[space.atmosphere.target_idx].uid, space.atmosphere.target_idx};
    }
    return config.space(space.active_def).atmosphere;
}

}
