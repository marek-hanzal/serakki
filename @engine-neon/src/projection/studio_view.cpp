// long-file: 304 lines; Studio query projections (instances, productionStatus, boardText, inspectState).
#include "projection/projection.hpp"
#include "error/failure.hpp"
#include "protocol/world_writer.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "production/material_allocator.hpp"
#include "protocol/skb2_writer.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <algorithm>
#include <stdexcept>
#include <unordered_set>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace neon {

namespace {

std::string_view work_status_str(std::uint64_t rem, bool runnable) noexcept {
    return !runnable ? "paused" : (rem != 0 ? "running" : "awaiting-outcome");
}

void write_blocker(Skb2Writer &w, const ConditionResult &gate) {
    if (!gate.condition_uid || gate.witness.rule_index == kNoDef)
        throw std::logic_error("Failed Condition lost its witness.");
    w.object(4U + (gate.witness.group_uid ? 1U : 0U));
    w.field("conditionUid", gate.condition_uid);
    w.field("ruleIndex", gate.witness.rule_index);
    w.field("hasHint", gate.has_hint);
    if (gate.witness.group_uid) w.field("ruleSetUid", gate.witness.group_uid);
    w.field("type", "availability-unmet");
}

} // namespace

void ProjectionService::write_instances(Skb2Writer &w, const World &world, const InstanceFilter &f) const {
    std::unordered_set<DefUid> def_set(f.definitions.begin(), f.definitions.end());
    w.object(2);
    w.key("instances");
    const std::size_t off = w.open_array();
    std::size_t count = 0;

    auto emit = [&](Slot s) {
        const DefUid uid = world.item_uid(s);
        if ((f.definition && *f.definition != uid) || (!def_set.empty() && !def_set.contains(uid))) return;
        w.object(5);
        w.field("itemId", world.item_id(s));
        w.field("revision", world.item_rev(s));
        w.field("itemUid", uid);
        w.key("location");
        w.val_loc(world.item_loc(s));
        w.key("schedule");
        if (world.item_has_schedule(s)) {
            const auto &def = cfg_.item(world.item_def(s));
            w.object(def.interval_receipts.size());
            for (std::uint32_t rslot = 0; rslot < def.interval_receipts.size(); ++rslot) {
                const auto &iv = (*def.intervals)[def.interval_receipts[rslot]];
                if (!iv.uid) throw Failure(WireErrorCode::invalid_runtime, iv.uid.error().message);
                w.num_key(*iv.uid);
                w.object(1);
                w.field("remainingMs", world.item_timer_remaining(s, rslot));
            }
        } else {
            w.null_val();
        }
        ++count;
    };

    std::vector<Identity> missing;
    if (!f.items.empty()) {
        struct Ordered {
            std::uint64_t order;
            Slot slot;
        };
        std::vector<Ordered> found;
        found.reserve(f.items.size());
        std::unordered_set<Identity> seen;
        for (Identity id : f.items) {
            if (!seen.insert(id).second) continue;
            const Slot s = world.find_item(id);
            if (s == kNoSlot) {
                missing.push_back(id);
            } else if (!f.space || world.item_loc(s).space == *f.space) {
                found.push_back({world.item_order_key(s), s});
            }
        }
        std::ranges::sort(found, {}, &Ordered::order);
        for (const auto &o : found) emit(o.slot);
    } else if (f.space) {
        if (const Slot sp = world.find_space(*f.space); sp != kNoSlot) {
            for (Slot s = world.first_space_item(sp); s != kNoSlot; s = world.next_space_item(s)) emit(s);
        }
    } else {
        for (Slot s = world.first_item(); s != kNoSlot; s = world.next_item(s)) emit(s);
    }
    w.close_array(off, count);

    w.key("missingItemIds");
    w.array(missing.size());
    for (Identity id : missing) w.int_val(id);
}

void ProjectionService::write_production_status(Skb2Writer &w, World &world, Identity owner_id) {
    const Slot owner = world.find_item(owner_id);
    if (owner == kNoSlot) {
        throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, owner_id}}, "Production owner is missing.");
    }
    const auto &item = cfg_.item(world.item_def(owner));
    const Slot active = world.item_job_slot(owner);

    w.object(5);
    w.field("ownerItemId", owner_id);
    w.field("itemUid", item.uid);
    w.key("location");
    w.val_loc(world.item_loc(owner));
    w.key("jobs");
    w.array(active != kNoSlot ? 1U : 0U);
    if (active != kNoSlot) {
        const auto &jb = world.job(active);
        const DefIdx ridx = cfg_.find_recipe(item.idx, jb.recipe_uid);
        if (ridx == kNoDef) {
            throw Failure(
                WireErrorCode::production_line_not_found,
                {{FailureField::item_id, owner_id}, {FailureField::production_uid, jb.recipe_uid}},
                "Paid Job recipe is missing."
            );
        }
        const auto run = eval_item_gate(world, owner, cfg_.recipe(ridx).run_while, true);
        const std::uint64_t rem = world.job_remaining_ms(active);
        w.object(7);
        w.field("jobId", jb.id);
        w.field("productionUid", jb.recipe_uid);
        w.field("durationMs", jb.duration_ms);
        w.field("remainingMs", rem);
        w.field("status", work_status_str(rem, run.active));
        w.field("canContinue", run.active);
        w.key("blockers");
        w.array(run.active ? 0U : 1U);
        if (!run.active) write_blocker(w, run);
    }

    w.key("lines");
    w.array(item.recipes.size());
    for (DefIdx ridx : item.recipes) {
        const auto &line = cfg_.recipe(ridx);
        const auto avail = eval_item_gate(world, owner, line.available, true);
        const auto run = eval_item_gate(world, owner, line.run_while, true);
        const auto inputs = alloc_.inspect(world, owner, line);
        const auto shown = eval_item_gate(world, owner, line.visible, false);
        const auto missing = static_cast<std::size_t>(
            std::ranges::count(inputs, false, &MaterialAllocator::Availability::ready)
        );
        const std::size_t rule_cnt = (avail.active ? 0U : 1U) + (run.active ? 0U : 1U);
        const bool enabled = world.item_hold(owner) == 0 && avail.active && run.active;

        w.object(8);
        w.field("productionUid", line.uid);
        w.field("shown", shown.active);
        w.field("enabled", enabled);
        w.field("runtimeMs", line.runtime_ms);
        w.field("inputsReady", missing == 0);
        w.key("inputs");
        w.array(inputs.size());
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            w.object(4);
            w.field("inputIndex", i);
            w.field("ready", inputs[i].ready);
            w.field("availableQuantity", inputs[i].available);
            w.field("missingQuantity", inputs[i].missing);
        }
        w.key("ruleBlockers");
        w.array(rule_cnt);
        if (!avail.active) write_blocker(w, avail);
        if (!run.active) write_blocker(w, run);
        w.key("start");
        w.object(2);
        w.field("allowed", enabled && missing == 0 && active == kNoSlot);
        w.key("blockers");
        w.array(rule_cnt + missing + (active != kNoSlot ? 1U : 0U));
        if (!avail.active) write_blocker(w, avail);
        if (!run.active) write_blocker(w, run);
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            if (!inputs[i].ready) {
                w.object(3);
                w.field("type", "missing-material");
                w.field("inputIndex", i);
                w.field("missingQuantity", inputs[i].missing);
            }
        }
        if (active != kNoSlot) {
            w.object(1);
            w.field("type", "owner-busy");
        }
    }
}

void ProjectionService::write_board_text(Skb2Writer &w, const World &world, Identity space_id) const {
    const Slot sp_slot = world.find_space(space_id);
    if (sp_slot == kNoSlot) {
        w.object(2);
        w.field("kind", "not-found");
        w.field("space", space_id);
        return;
    }
    const auto &sp = world.space(sp_slot);
    const auto &sdef = cfg_.space(sp.active_def);
    w.object(8);
    w.field("kind", "ready");
    w.field("space", space_id);
    w.field("spaceUid", sdef.uid);
    w.field("current", space_id == world.current_space());
    w.field("width", static_cast<std::uint64_t>(sdef.width));
    w.field("height", static_cast<std::uint64_t>(sdef.height));
    w.key("mask");
    w.array(sdef.disabled_mask.size());
    for (const auto pt : sdef.disabled_mask) {
        w.object(2);
        w.field("x", pt.x);
        w.field("y", pt.y);
    }
    w.key("items");
    w.array(sp.item_count);
    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        const auto loc = world.item_loc(s);
        w.object(3);
        w.field("itemId", world.item_id(s));
        w.field("itemUid", world.item_uid(s));
        w.key("position");
        w.object(2);
        w.field("x", loc.x);
        w.field("y", loc.y);
    }
}

void ProjectionService::write_inspect_item(Skb2Writer &w, const World &world, Identity selected_item) const {
    const Slot sel = world.find_item(selected_item);
    if (sel == kNoSlot) {
        w.object(1);
        w.field("kind", "not-found");
        return;
    }
    std::unordered_set<Identity> roots{selected_item};
    bool added = true;
    while (added) {
        added = false;
        for (Slot sp = world.first_space(); sp != kNoSlot; sp = world.next_space(sp)) {
            if (roots.contains(world.space(sp).owner_id)) {
                for (Slot it = world.first_space_item(sp); it != kNoSlot; it = world.next_space_item(it)) {
                    added = roots.insert(world.item_id(it)).second || added;
                }
            }
        }
    }
    w.object(2);
    w.field("kind", "item");
    w.key("value");
    w.object(4);
    w.key("selectedItem");
    write_live_item_val(w, world, sel, true);
    w.key("inventoryRootItems");
    w.array(roots.size() - 1);
    for (Slot it = world.first_item(); it != kNoSlot; it = world.next_item(it)) {
        if (world.item_id(it) != selected_item && roots.contains(world.item_id(it))) {
            write_live_item_val(w, world, it, true);
        }
    }
    w.key("jobs");
    const std::size_t joff = w.open_array();
    std::size_t jcnt = 0;
    for (Slot jb = world.first_job(); jb != kNoSlot; jb = world.next_job(jb)) {
        if (roots.contains(world.job(jb).owner_id)) {
            write_job_val(w, world, jb);
            ++jcnt;
        }
    }
    w.close_array(joff, jcnt);
    w.key("ownedInventorySpaces");
    const std::size_t soff = w.open_array();
    std::size_t scnt = 0;
    for (Slot sp = world.first_space(); sp != kNoSlot; sp = world.next_space(sp)) {
        const auto &row = world.space(sp);
        if (roots.contains(row.owner_id)) {
            w.object(4);
            w.field("ownerItemId", row.owner_id);
            w.field("spaceUid", row.creating_def);
            w.field("space", row.id);
            w.field("activeSpaceUid", cfg_.space(row.active_def).uid);
            ++scnt;
        }
    }
    w.close_array(soff, scnt);
}

} // namespace neon
