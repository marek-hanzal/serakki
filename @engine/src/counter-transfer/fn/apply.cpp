#include "counter-transfer/fn/apply.hpp"
#include "counter/fn/edit.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "definition/schema/reference.hpp"
#include "item-replace/schema/replacement.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/schema/transfer.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/refusal.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <expected>
#include <optional>
#include <vector>

namespace serakki::counter::transfer {

    serakki::outcome::Status apply(
        serakki::session::Session &session,
        const serakki::outcome::plan::Transfer &effect,
        const std::optional<serakki::item::replace::Replacement> &replacement
    ) {
        if (!replacement || replacement->source_id != effect.owner_id) {
            return {};
        }

        const auto &items = session.items;
        const auto successor_slot = serakki::item::find(items, replacement->successor_id);
        if (successor_slot == slot::kNoSlot) {
            return {};
        }
        if (items.holds[successor_slot] != 0) {
            return std::unexpected(serakki::outcome::held(replacement->successor_id));
        }

        for (const auto &counter : replacement->source_counters) {
            if (counter.definition_index != effect.counter.index) {
                continue;
            }
            serakki::counter::set(session, successor_slot, effect.counter.uid, effect.counter.index, counter.state);
            break;
        }
        return {};
    }

} // namespace serakki::counter::transfer
