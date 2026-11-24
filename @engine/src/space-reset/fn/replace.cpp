#include "space-reset/fn/replace.hpp"

#include "atmosphere/fn/override.hpp"
#include "board-index/fn/edit.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/schema/items.hpp"
#include "item/schema/order_key.hpp"
#include "record/fn/append.hpp"
#include "record/fn/store_capture.hpp"
#include "record/schema/records.hpp"
#include "retirement/fn/retire.hpp"
#include "retirement/schema/aborted_job.hpp"
#include "retirement/schema/report.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/operation.hpp"

#include <algorithm>
#include <cstddef>
#include <functional>
#include <memory>
#include <utility>
#include <vector>

namespace serakki::space::reset {

    using serakki::item::record::RemoveRecord;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::space::record::NavigationRecord;
    using serakki::space::record::ResetRecord;
    using serakki::uid::Uid;

    void replace(
        serakki::session::Session &session,
        Slot space_slot,
        definition::Index new_def_idx,
        serakki::record::Records &records,
        Uid home_uid
    ) {
        /*
         * 1. Destroy all items in this space (and recursively their inventories).
         * Roots directly on this board stay first in board order; descendants from owned inventories
         * follow sorted in Session row order (`session.items.order_keys`).
         */
        std::vector<Slot> to_destroy;
        for (Slot s = session.spaces.rows[space_slot].item_head; s != kNoSlot; s = session.items.next_in_space[s]) {
            to_destroy.push_back(s);
        }
        retirement::Report combined{};
        std::vector<std::pair<item::OrderKey, serakki::item::state::ItemState>> descendants;
        retirement::Report sub{};
        for (Slot item_slot : to_destroy) {
            if (session.items.ids[item_slot] != 0) {
                sub.items.clear();
                sub.item_orders.clear();
                sub.aborted_jobs.clear();
                sub.evacuated_from = 0;
                sub.evacuated_to = 0;
                sub.evacuated_def = 0;
                serakki::retirement::retire_item(session, item_slot, sub, home_uid);
                if (sub.evacuated_from && !combined.evacuated_from) {
                    combined.evacuated_from = sub.evacuated_from;
                    combined.evacuated_to = sub.evacuated_to;
                    combined.evacuated_def = sub.evacuated_def;
                }
                if (!sub.items.empty()) {
                    combined.items.push_back(std::move(sub.items[0]));
                    for (std::size_t i = 1; i < sub.items.size(); ++i) {
                        descendants.emplace_back(sub.item_orders[i], std::move(sub.items[i]));
                    }
                }
            }
        }
        if (descendants.size() > 1) {
            std::ranges::sort(descendants, {}, &std::pair<item::OrderKey, serakki::item::state::ItemState>::first);
        }
        for (auto &d : descendants) {
            combined.items.push_back(std::move(d.second));
        }
        if (combined.evacuated_from) {
            serakki::record::append(
                records,
                NavigationRecord{combined.evacuated_from, combined.evacuated_to, combined.evacuated_def}
            );
        }
        for (auto &ci : combined.items) {
            const auto cap = serakki::record::store_capture(records, std::move(ci));
            serakki::record::append(records, RemoveRecord{cap});
        }

        /* 2. Clear atmosphere override. */
        serakki::atmosphere::clear(session, space_slot);

        /* 3. Replace active_def and rebuild grid. */
        if (session.spaces.rows[space_slot].active_def != new_def_idx) {
            serakki::undo::log(
                session.journal,
                undo::Entry{
                    .operation = undo::Operation::space_active_def,
                    .slot = space_slot,
                    .payload = {.space_definition = session.spaces.rows[space_slot].active_def},
                }
            );
            session.spaces.rows[space_slot].active_def = new_def_idx;
            serakki::board::index::rebuild(session.spaces, session.items, session.config->spaces, space_slot);
        }

        /* 4. Populate fresh initial items and record ResetRecord. */
        serakki::space::populate(session, space_slot);
        const Uid new_uid = session.config->spaces.entries[new_def_idx].uid;
        serakki::record::append(records, ResetRecord{session.spaces.rows[space_slot].id, new_uid, false});
        session.dirty = true;
    }

} // namespace serakki::space::reset
