#include "space/fn/lifecycle.hpp"
#include "space-destination/fn/ensure.hpp"
#include "identity/schema/identity.hpp"
#include "definition/fn/found.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/refusal.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space/schema/spaces.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/reference.hpp"

#include <expected>
#include <string>
#include <vector>

namespace serakki::space::destination {

std::expected<serakki::slot::Slot, serakki::outcome::Refusal> ensure(
    serakki::session::Session &session,
    serakki::record::Records &records,
    definition::Reference definition,
    serakki::identity::Identity owner_id
) {
    if (!definition::found(definition)) {
        return std::unexpected(serakki::outcome::Refusal{
            serakki::outcome::SpaceRefusal{0, definition.uid}, "Space definition is missing."
        });
    }
    if (owner_id == 0)
        return serakki::space::ensure_global(session, definition.index, &records);

    const auto &items = session.items;
    const auto owner_slot = serakki::item::find(items, owner_id);
    if (owner_slot == slot::kNoSlot) return slot::kNoSlot;
    const auto existing = serakki::space::address::find(session.spaces.by_address, {owner_id, definition.uid});
    if (existing != slot::kNoSlot) return existing;
    if (items.holds[owner_slot] != 0)
        return std::unexpected(serakki::outcome::held(owner_id));
    return serakki::space::ensure_inventory(session, owner_id, definition.index, &records);
}

}
