#include "space/fn/current.hpp"

#include "config/schema/config.hpp"
#include "kernel/types.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"
#include "runtime/service/runtime.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <vector>

namespace serakki::space {

Current current(const serakki::runtime::Runtime &runtime) noexcept {
    const auto id = runtime.current_space();
    const auto &spaces = runtime.spaces();
    const auto slot = serakki::space::find(spaces, id);
    return {
        .id = id,
        .definition_uid = slot != neon::kNoSlot ? runtime.config().spaces.entries[spaces.rows[slot].active_def].uid : 0,
    };
}

}
