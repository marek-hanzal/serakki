#include "item-remove/fn/apply.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "outcome-plan/schema/remove.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/outcome_types.hpp"
#include "record/service/records.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"

#include <expected>

namespace serakki::item::remove {

neon::OutcomeStatus apply(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const serakki::outcome::plan::Remove &effect,
    neon::DefIdx expected_definition
) {
    const auto &items = runtime.items();
    const auto owner_slot = items.find(effect.owner_id);
    if (owner_slot == neon::kNoSlot || items.definition_index(owner_slot) != expected_definition)
        return {};
    if (items.hold(owner_slot) != 0)
        return std::unexpected(serakki::outcome::held(effect.owner_id));

    const auto location = items.location(owner_slot);
    const auto item_uid = runtime.item_uid(owner_slot);
    const auto home_uid = runtime.config().start().current_space.uid;
    records.append_item_retirement(runtime.retire_item_tree(owner_slot, home_uid));
    records.append(serakki::item::record::DisappearRecord{effect.owner_id, item_uid, location, 0, true});
    return {};
}

}
