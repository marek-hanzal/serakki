#include "production-control/fn/start.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "recipe/fn/find.hpp"
#include "error/failure.hpp"
#include "item-reference/fn/resolve.hpp"
#include "item-reference/schema/board.hpp"
#include "item-reference/schema/reference.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/start.hpp"
#include "kernel/types.hpp"
#include "production-control/fn/enabled.hpp"
#include "item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <string>
#include <vector>

namespace serakki::production::control {

serakki::job::state::JobState start(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const serakki::item::reference::Board &owner,
    serakki::uid::Uid recipe_uid,
    serakki::condition::Scratch &conditions,
    serakki::production::input::Scratch &inputs
) {
    const serakki::slot::Slot owner_slot =
        serakki::item::reference::resolve(runtime, {owner.id, 0, owner.def_uid, owner.location, false});
    const auto recipe_index = serakki::recipe::find(
        runtime.config().recipes, runtime.items().definitions[owner_slot], recipe_uid
    );
    if (recipe_index == neon::kNoDef || !enabled(runtime, owner_slot, recipe_index, std::nullopt, conditions)) {
        throw neon::Failure(
            neon::WireErrorCode::control_unavailable,
            {{neon::FailureField::item_id, owner.id}, {neon::FailureField::production_uid, recipe_uid}},
            "Line control is unavailable."
        );
    }

    return serakki::job::start(runtime, records, owner_slot, recipe_index, false, conditions, inputs);
}

}
