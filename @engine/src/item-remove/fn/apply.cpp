#include "item-remove/fn/apply.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/schema/remove.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/refusal.hpp"
#include "record/fn/append.hpp"
#include "record/fn/append_retirement.hpp"
#include "record/schema/records.hpp"
#include "retirement/fn/retire.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "start/schema/definition.hpp"

#include <expected>
#include <memory>
#include <vector>

namespace serakki::item::remove {

    serakki::outcome::Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Remove &effect,
        definition::Index expected_definition
    ) {
        const auto &items = session.items;
        const auto owner_slot = serakki::item::find(items, effect.owner_id);
        if (owner_slot == slot::kNoSlot || items.definitions[owner_slot] != expected_definition) {
            return {};
        }
        if (items.holds[owner_slot] != 0) {
            return std::unexpected(serakki::outcome::held(effect.owner_id));
        }

        const auto location = items.locations[owner_slot];
        const auto item_uid = serakki::item::definition_uid(session.items, session.config->items, owner_slot);
        const auto home_uid = session.config->start.current_space.uid;
        serakki::record::append_retirement(records, serakki::retirement::retire(session, owner_slot, home_uid));
        serakki::record::append(
            records,
            serakki::item::record::DisappearRecord{effect.owner_id, item_uid, location, 0, true}
        );
        return {};
    }

} // namespace serakki::item::remove
