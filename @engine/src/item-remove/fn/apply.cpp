#include "item-remove/fn/apply.hpp"

#include "config/schema/config.hpp"
#include "kernel/types.hpp"
#include "outcome-plan/schema/remove.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/outcome_types.hpp"
#include "record/fn/append.hpp"
#include "record/fn/append_retirement.hpp"
#include "record/schema/records.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "definition/schema/def_ref.hpp"
#include "start/schema/definition.hpp"
#include "board-location/schema/location.hpp"

#include <expected>
#include <vector>

namespace serakki::item::remove {

neon::OutcomeStatus apply(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const serakki::outcome::plan::Remove &effect,
    neon::DefIdx expected_definition
) {
    const auto &items = runtime.items();
    const auto owner_slot = serakki::item::find(items, effect.owner_id);
    if (owner_slot == neon::kNoSlot || items.definitions[owner_slot] != expected_definition)
        return {};
    if (items.holds[owner_slot] != 0)
        return std::unexpected(serakki::outcome::held(effect.owner_id));

    const auto location = items.locations[owner_slot];
    const auto item_uid = runtime.item_uid(owner_slot);
    const auto home_uid = runtime.config().start.current_space.uid;
    serakki::record::append_retirement(records, runtime.retire_item_tree(owner_slot, home_uid));
    serakki::record::append(
        records, serakki::item::record::DisappearRecord{effect.owner_id, item_uid, location, 0, true}
    );
    return {};
}

}
