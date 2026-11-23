#include "runtime/service/runtime.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "runtime-retirement/schema/aborted_job.hpp"
#include "runtime-retirement/schema/report.hpp"
#include "space/fn/find.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/item_snapshot.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "runtime-undo/schema/space_snapshot.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"
#include "recipe/schema/recipe.hpp"
#include "space/schema/definition.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"
#include "space/schema/catalog.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <string>
#include <utility>
#include <vector>

namespace serakki::runtime {

using neon::Failure;
using neon::FailureField;
using neon::SmallVec;
using neon::WireErrorCode;
using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;
using serakki::uid::Uid;
using BoardLocation = serakki::board::location::Location;

void Runtime::retire_item_into(Slot root_slot, retirement::Report &report, Uid home_uid) {
    if (items_.ids[root_slot] == 0) return;

    const Identity id = items_.ids[root_slot];
    const Uid def_uid = config_.items.entries[items_.definitions[root_slot]].uid;
    const BoardLocation loc = items_.locations[root_slot];
    report.items.push_back(read_item_state(root_slot, true));
    report.item_orders.push_back(items_.order_keys[root_slot]);
    const Slot jslot = items_.job_slots[root_slot];
    if (jslot != kNoSlot) {
        const auto &jr = jobs_.rows[jslot];
        report.aborted_jobs.push_back({loc.space, jr.id, id, def_uid, config_.recipes.entries[jr.recipe_idx].uid});
        erase_job(jslot);
    }
    SmallVec<Slot, 4> owned_spaces;
    for (Slot space_slot = serakki::space::first_owned(spaces_, id); space_slot != kNoSlot;
         space_slot = spaces_.rows[space_slot].owner_next) {
        owned_spaces.push_back(space_slot);
    }
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto snap_idx = static_cast<undo::SnapshotIndex>(journal_.items.size());
        journal_.items.push_back(snapshot_item_for_undo(root_slot));
        undo::Entry e{};
        e.op = undo::Operation::destroy_item;
        e.slot = root_slot;
        e.p.snap.idx = snap_idx;
        log_entry(e);
    }
    destroy_item_leaf(root_slot, true);
    for (Slot sp : owned_spaces) {
        if (spaces_.rows[sp].alive) destroy_space_into(sp, report, home_uid);
    }
    dirty_ = true;
}

retirement::Report Runtime::retire_item_tree(Slot root_slot, Uid home_uid) {
    retirement::Report report{};
    retire_item_into(root_slot, report, home_uid);
    /* Root item stays first; sort all descendant removals once in Runtime row order (`items_.order_keys`). */
    if (report.items.size() > 2) {
        std::vector<std::size_t> idx(report.items.size() - 1);
        for (std::size_t i = 0; i < idx.size(); ++i) idx[i] = i + 1;
        std::ranges::sort(idx, [&](std::size_t a, std::size_t b) {
            return report.item_orders[a] < report.item_orders[b];
        });
        std::vector<serakki::item::state::ItemState> sorted_items;
        std::vector<std::uint64_t> sorted_orders;
        sorted_items.reserve(report.items.size());
        sorted_orders.reserve(report.item_orders.size());
        sorted_items.push_back(std::move(report.items[0]));
        sorted_orders.push_back(report.item_orders[0]);
        for (std::size_t i : idx) {
            sorted_items.push_back(std::move(report.items[i]));
            sorted_orders.push_back(report.item_orders[i]);
        }
        report.items = std::move(sorted_items);
        report.item_orders = std::move(sorted_orders);
    }
    return report;
}

void Runtime::destroy_space_into(Slot space_slot, retirement::Report &report, Uid home_uid) {
    SmallVec<Slot, 16> children;
    for (Slot s = spaces_.rows[space_slot].item_head; s != kNoSlot; s = items_.next_in_space[s]) {
        children.push_back(s);
    }
    for (Slot item_slot : children) {
        if (items_.ids[item_slot] != 0) {
            retire_item_into(item_slot, report, home_uid);
        }
    }

    const Identity destroyed_id = spaces_.rows[space_slot].id;
    const Uid destroyed_def_uid = config_.spaces.entries[spaces_.rows[space_slot].active_def].uid;

    if (header_.previous_space == destroyed_id) set_previous_space(0);

    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto snap_idx = static_cast<undo::SnapshotIndex>(journal_.spaces.size());
        journal_.spaces.push_back(snapshot_space_for_undo(space_slot));
        undo::Entry e{};
        e.op = undo::Operation::destroy_space;
        e.slot = space_slot;
        e.p.snap.idx = snap_idx;
        log_entry(e);
    }
    destroy_space_leaf(space_slot, true);

    if (header_.current_space == destroyed_id) {
        const Slot home_slot = serakki::space::address::find(spaces_.by_address, {0, home_uid});
        if (home_slot == kNoSlot) {
            throw Failure(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, home_uid}},
                "Home Space is missing during evacuation."
            );
        }
        const Identity home_id = spaces_.rows[home_slot].id;
        set_current_space(home_id);
        if (!report.evacuated_from) {
            report.evacuated_from = destroyed_id;
            report.evacuated_to = home_id;
            report.evacuated_def = destroyed_def_uid;
        }
    }
    dirty_ = true;
}

}
