#include "item-remove/fn/execute.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-reference/fn/resolve.hpp"
#include "item-reference/schema/reference.hpp"
#include "item-remove/schema/result.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/schema/items.hpp"
#include "record/fn/append.hpp"
#include "record/fn/append_retirement.hpp"
#include "record/schema/records.hpp"
#include "retirement/fn/retire.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "start/schema/definition.hpp"

#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

namespace serakki::item::remove {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::slot::Slot;

    Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Reference &item_reference
    ) {
        const Slot item_slot = serakki::item::reference::resolve(session, item_reference);
        const Identity item_id = item_reference.item;
        const auto &items = session.items;
        const auto location = items.locations[item_slot];
        if (location.space != session.header.current_space) {
            throw error::make(
                WireErrorCode::item_outside_active_space,
                {{FailureField::item_id, item_id}, {FailureField::space, location.space}},
                "Item is not in the active Space."
            );
        }
        if (items.holds[item_slot] != 0) {
            throw error::make(WireErrorCode::item_held, {{FailureField::item_id, item_id}}, "Item is held.");
        }

        serakki::record::append(
            records,
            serakki::item::record::DisappearRecord{
                item_id,
                serakki::item::definition_uid(session.items, session.config->items, item_slot),
                location,
                0,
                true}
        );
        const auto home_uid = session.config->start.current_space.uid;
        const auto root_capture =
            serakki::record::append_retirement(records, serakki::retirement::retire(session, item_slot, home_uid));
        if (!root_capture) {
            throw std::logic_error("Exact retirement lost its terminal capture.");
        }
        return {*root_capture};
    }

} // namespace serakki::item::remove
