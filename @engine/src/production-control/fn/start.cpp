#include "production-control/fn/start.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item-reference/fn/resolve.hpp"
#include "item-reference/schema/board.hpp"
#include "item-reference/schema/reference.hpp"
#include "item/schema/items.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/start.hpp"
#include "production-control/fn/enabled.hpp"
#include "recipe/fn/find.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace serakki::production::control {

    serakki::job::state::JobState start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Board &owner,
        serakki::uid::Uid recipe_uid,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const serakki::slot::Slot owner_slot =
            serakki::item::reference::resolve(session, {owner.id, 0, owner.def_uid, owner.location, false});
        const auto recipe_index =
            serakki::recipe::find(session.config->recipes, session.items.definitions[owner_slot], recipe_uid);
        if (recipe_index == definition::kNoIndex ||
            !enabled(session, owner_slot, recipe_index, std::nullopt, conditions)) {
            throw error::make(
                serakki::error::WireErrorCode::control_unavailable,
                {{serakki::error::FailureField::item_id, owner.id},
                 {serakki::error::FailureField::production_uid, recipe_uid}},
                "Line control is unavailable."
            );
        }

        return serakki::job::start(session, records, owner_slot, recipe_index, false, conditions, inputs);
    }

} // namespace serakki::production::control
