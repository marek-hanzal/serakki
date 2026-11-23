#include "runtime/service/runtime.hpp"
#include "board-index/fn/edit.hpp"
#include "config/schema/config.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/types.hpp"
#include "record/fn/append.hpp"
#include "record/fn/store_capture.hpp"
#include "record/schema/records.hpp"
#include "item/schema/items.hpp"
#include "item/schema/order_key.hpp"
#include "runtime-retirement/schema/aborted_job.hpp"
#include "runtime-retirement/schema/report.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <algorithm>
#include <cstddef>
#include <functional>
#include <utility>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoSlot;
using serakki::item::record::RemoveRecord;
using serakki::slot::Slot;
using serakki::space::record::NavigationRecord;
using serakki::space::record::ResetRecord;
using serakki::uid::Uid;

void Runtime::reset_space(Slot space_slot, DefIdx new_def_idx, serakki::record::Records &records, Uid home_uid) {
    /*
     * 1. Destroy all items in this space (and recursively their inventories).
     * Roots directly on this board stay first in board order; descendants from owned inventories
     * follow sorted in Runtime row order (`items_.order_keys`).
     */
    std::vector<Slot> to_destroy;
    for (Slot s = spaces_.rows[space_slot].item_head; s != kNoSlot; s = items_.next_in_space[s]) {
        to_destroy.push_back(s);
    }
    retirement::Report combined{};
    std::vector<std::pair<item::OrderKey, serakki::item::state::ItemState>> descendants;
    retirement::Report sub{};
    for (Slot item_slot : to_destroy) {
        if (items_.ids[item_slot] != 0) {
            sub.items.clear();
            sub.item_orders.clear();
            sub.aborted_jobs.clear();
            sub.evacuated_from = 0;
            sub.evacuated_to = 0;
            sub.evacuated_def = 0;
            retire_item_into(item_slot, sub, home_uid);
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
    for (auto &d : descendants) combined.items.push_back(std::move(d.second));
    if (combined.evacuated_from) {
        serakki::record::append(
            records, NavigationRecord{combined.evacuated_from, combined.evacuated_to, combined.evacuated_def}
        );
    }
    for (auto &ci : combined.items) {
        const auto cap = serakki::record::store_capture(records, std::move(ci));
        serakki::record::append(records, RemoveRecord{cap});
    }

    /* 2. Clear atmosphere override. */
    clear_atmosphere(space_slot);

    /* 3. Replace active_def and rebuild grid. */
    if (spaces_.rows[space_slot].active_def != new_def_idx) {
        undo::Entry e{};
        e.op = undo::Operation::space_active_def;
        e.slot = space_slot;
        e.p.space_definition = spaces_.rows[space_slot].active_def;
        log_entry(e);
        spaces_.rows[space_slot].active_def = new_def_idx;
        serakki::board::index::rebuild(spaces_, items_, config_.spaces, space_slot);
    }

    /* 4. Populate fresh initial items and record ResetRecord. */
    populate_space_initial(space_slot);
    const Uid new_uid = config_.spaces.entries[new_def_idx].uid;
    serakki::record::append(records, ResetRecord{spaces_.rows[space_slot].id, new_uid, false});
    dirty_ = true;
}

}
