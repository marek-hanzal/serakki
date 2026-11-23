#include "item-remove/fn/execute.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "item-reference/fn/resolve.hpp"
#include "item-reference/schema/reference.hpp"
#include "item-remove/schema/result.hpp"
#include "record/fn/append.hpp"
#include "record/fn/append_retirement.hpp"
#include "record/schema/records.hpp"
#include "item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"
#include "start/schema/definition.hpp"

#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

namespace serakki::item::remove {

using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;
using serakki::identity::Identity;
using serakki::slot::Slot;

Result execute(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const serakki::item::reference::Reference &item_reference
) {
    const Slot item_slot = serakki::item::reference::resolve(runtime, item_reference);
    const Identity item_id = item_reference.item;
    const auto &items = runtime.items();
    const auto location = items.locations[item_slot];
    if (location.space != runtime.current_space()) {
        throw Failure(
            WireErrorCode::item_outside_active_space,
            {{FailureField::item_id, item_id}, {FailureField::space, location.space}},
            "Item is not in the active Space."
        );
    }
    if (items.holds[item_slot] != 0)
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, item_id}}, "Item is held.");

    serakki::record::append(
        records,
        serakki::item::record::DisappearRecord{item_id, runtime.item_uid(item_slot), location, 0, true}
    );
    const auto home_uid = runtime.config().start.current_space.uid;
    const auto root_capture = serakki::record::append_retirement(
        records, runtime.retire_item_tree(item_slot, home_uid)
    );
    if (!root_capture) throw std::logic_error("Exact retirement lost its terminal capture.");
    return {*root_capture};
}

}
