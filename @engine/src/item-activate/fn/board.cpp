#include "item-activate/fn/board.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item-reference/fn/resolve.hpp"
#include "item-reference/schema/reference.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/start.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <memory>
#include <string>
#include <vector>

namespace serakki::item::activate {

    serakki::job::state::JobState board(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Reference &item_reference,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const serakki::slot::Slot owner_slot = serakki::item::reference::resolve(session, item_reference);
        if (item_reference.location.space != session.header.current_space) {
            throw error::make(
                serakki::error::WireErrorCode::board_item_reference_conflict,
                {{serakki::error::FailureField::item_id, item_reference.item}},
                "Item not in active Space."
            );
        }
        const auto &definition = session.config->items.entries[session.items.definitions[owner_slot]];
        if (definition.recipes.size() != 1) {
            throw error::make(
                serakki::error::WireErrorCode::action_line_unavailable,
                "Action requires exactly one recipe."
            );
        }
        return serakki::job::start(session, records, owner_slot, definition.recipes.front(), true, conditions, inputs);
    }

} // namespace serakki::item::activate
