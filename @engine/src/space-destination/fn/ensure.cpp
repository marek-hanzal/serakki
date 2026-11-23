#include "space-destination/fn/ensure.hpp"

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/outcome_types.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space/schema/spaces.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"

#include <expected>
#include <string>
#include <vector>

namespace serakki::space::destination {

std::expected<serakki::slot::Slot, neon::OutcomeRefusal> ensure(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    neon::DefRef definition,
    serakki::identity::Identity owner_id
) {
    if (!definition.found()) {
        return std::unexpected(neon::OutcomeRefusal{
            neon::SpaceRefusal{0, definition.uid}, "Space definition is missing."
        });
    }
    if (owner_id == 0)
        return runtime.ensure_global_space(definition.idx, &records);

    const auto &items = runtime.items();
    const auto owner_slot = serakki::item::find(items, owner_id);
    if (owner_slot == neon::kNoSlot) return neon::kNoSlot;
    const auto existing = serakki::space::address::find(runtime.spaces().by_address, {owner_id, definition.uid});
    if (existing != neon::kNoSlot) return existing;
    if (items.holds[owner_slot] != 0)
        return std::unexpected(serakki::outcome::held(owner_id));
    return runtime.ensure_inventory_space(owner_id, definition.idx, &records);
}

}
