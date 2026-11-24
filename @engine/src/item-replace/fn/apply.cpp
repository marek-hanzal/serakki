#include "item-replace/fn/apply.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "item-replace/schema/replacement.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/schema/replace.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/refusal.hpp"
#include "record/fn/append.hpp"
#include "record/fn/append_retirement.hpp"
#include "record/schema/records.hpp"
#include "retirement/fn/retire.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "start/schema/definition.hpp"
#include "vector/fn/view.hpp"

#include <expected>
#include <memory>
#include <optional>
#include <span>
#include <utility>
#include <vector>

namespace serakki::item::replace {

    std::expected<std::optional<Replacement>, serakki::outcome::Refusal> apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Replace &effect,
        definition::Index expected_definition
    ) {
        const auto &items = session.items;
        const auto source_slot = serakki::item::find(items, effect.owner_id);
        if (source_slot == slot::kNoSlot || items.definitions[source_slot] != expected_definition) {
            return std::nullopt;
        }
        if (items.holds[source_slot] != 0) {
            return std::unexpected(serakki::outcome::held(effect.owner_id));
        }

        const auto location = items.locations[source_slot];
        const auto space_slot = items.space_slots[source_slot];
        const auto source_uid = serakki::item::definition_uid(session.items, session.config->items, source_slot);
        const auto counters = vector::view(items.counter_entries[source_slot]);
        std::vector<serakki::counter::runtime::CounterRuntime> captured(counters.begin(), counters.end());

        const auto home_uid = session.config->start.current_space.uid;
        auto retirement = serakki::retirement::retire(session, source_slot, home_uid);
        const auto successor_slot =
            serakki::item::create(session, effect.next_item.index, space_slot, location.x, location.y);
        const auto successor_id = items.ids[successor_slot];

        serakki::record::append_retirement(records, std::move(retirement));
        serakki::record::append(
            records,
            serakki::item::record::DisappearRecord{effect.owner_id, source_uid, location, successor_id, true}
        );
        serakki::record::append(
            records,
            serakki::item::record::SpawnRecord{successor_id, effect.next_item.uid, effect.owner_id, location}
        );
        return Replacement{effect.owner_id, successor_id, std::move(captured)};
    }

} // namespace serakki::item::replace
