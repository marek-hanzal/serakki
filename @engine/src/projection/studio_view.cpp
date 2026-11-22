// long-file: 278 lines; cohesive Studio instances, production status, board text, and item inspection SKB3 projections.
#include "projection/projection.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "production/material_allocator.hpp"
#include "protocol/skb3_writer.hpp"
#include "skb3-item-state/fn/write.hpp"
#include "skb3-job-state/fn/write.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <optional>
#include <stdexcept>
#include <string>
#include <unordered_set>
#include <vector>
#include <utility>

namespace neon {

using serakki::runtime::Runtime;

using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;

namespace {

std::uint8_t work_status_code(std::uint64_t rem, bool runnable) noexcept {
    return !runnable ? 1U : (rem != 0 ? 2U : 3U);
}

void write_witness(Skb3Writer &w, const ConditionResult &gate) {
    if (!gate.condition_uid || gate.witness.rule_index == kNoDef)
        throw std::logic_error("Failed Condition lost its witness.");
    w.varint(gate.condition_uid);
    w.varint(gate.witness.rule_index);
    const std::uint8_t fl = static_cast<std::uint8_t>((gate.has_hint ? 1U : 0U) | (gate.witness.group_uid ? 2U : 0U));
    w.u8(fl);
    if (gate.witness.group_uid) w.varint(gate.witness.group_uid);
}

} // namespace

void ProjectionService::write_instances(Skb3Writer &w, const Runtime &world, const InstanceFilter &f) const {
    const auto &items = world.items();
    std::unordered_set<Uid> def_set(f.definitions.begin(), f.definitions.end());
    std::vector<Slot> matched;
    std::vector<Identity> missing;

    auto accept = [&](Slot s) {
        const Uid uid = world.item_uid(s);
        if ((f.definition && *f.definition != uid) || (!def_set.empty() && !def_set.contains(uid))) return;
        matched.push_back(s);
    };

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
            const Slot s = items.find(id);
            if (s == kNoSlot) {
                missing.push_back(id);
            } else if (!f.space || items.location(s).space == *f.space) {
                found.push_back({items.order_key(s), s});
            }
        }
        std::ranges::sort(found, {}, &Ordered::order);
        for (const auto &o : found) accept(o.slot);
    } else if (f.space) {
        if (const Slot sp = world.spaces().find(*f.space); sp != kNoSlot) {
            for (Slot s = world.first_space_item(sp); s != kNoSlot; s = world.next_space_item(s)) accept(s);
        }
    } else {
        for (Slot item_slot = items.first(); item_slot != kNoSlot; item_slot = items.next(item_slot)) accept(item_slot);
    }

    w.varint(matched.size());
    for (Slot s : matched) {
        w.varint(items.id(s));
        w.varint(items.revision(s));
        w.varint(world.item_uid(s));
        w.write_loc(items.location(s));
        const bool has_sc = items.has_schedule(s);
        w.bool_val(has_sc);
        if (has_sc) {
            const auto &def = cfg_.item(items.definition_index(s));
            w.varint(def.interval_receipts.size());
            for (std::uint32_t rslot = 0; rslot < def.interval_receipts.size(); ++rslot) {
                const auto &iv = def.intervals[def.interval_receipts[rslot]];
                w.varint(iv.uid);
                w.varint(world.item_timer_remaining(s, rslot));
            }
        }
    }
    w.varint(missing.size());
    for (Identity id : missing) w.varint(id);
}

void ProjectionService::write_production_status(Skb3Writer &w, Runtime &world, Identity owner_id) {
    const Slot owner = world.items().find(owner_id);
    if (owner == kNoSlot) {
        throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, owner_id}}, "Production owner is missing.");
    }
    const auto &item = cfg_.item(world.items().definition_index(owner));
    const Slot active = world.items().job_slot(owner);

    w.varint(owner_id);
    w.varint(item.uid);
    w.write_loc(world.items().location(owner));
    w.varint(active != kNoSlot ? 1U : 0U);
    if (active != kNoSlot) {
        const auto &jb = world.jobs()[active];
        const auto &recipe = cfg_.recipe(jb.recipe_idx);
        const auto run = eval_recipe_gate(world, owner, recipe.run_while_idx, true);
        const std::uint64_t rem = world.job_remaining_ms(active);
        w.varint(jb.id);
        w.varint(recipe.uid);
        w.varint(jb.duration_ms);
        w.varint(rem);
        w.u8(work_status_code(rem, run.active));
        w.bool_val(run.active);
        w.varint(run.active ? 0U : 1U);
        if (!run.active) write_witness(w, run);
    }

    w.varint(item.recipes.size());
    for (DefIdx ridx : item.recipes) {
        const auto &line = cfg_.recipe(ridx);
        const auto avail = eval_recipe_gate(world, owner, line.available_idx, true);
        const auto run = eval_recipe_gate(world, owner, line.run_while_idx, true);
        const auto inputs = alloc_.inspect(world, owner, line);
        const auto shown = eval_recipe_gate(world, owner, line.visible_idx, false);
        const auto missing = static_cast<std::size_t>(
            std::ranges::count(inputs, false, &MaterialAllocator::Availability::ready)
        );
        const std::size_t rule_cnt = (avail.active ? 0U : 1U) + (run.active ? 0U : 1U);
        const bool enabled = world.items().hold(owner) == 0 && avail.active && run.active;
        const bool allowed = enabled && missing == 0 && active == kNoSlot;

        w.varint(line.uid);
        const std::uint8_t fl = static_cast<std::uint8_t>(
            (shown.active ? 1U : 0U) | (enabled ? 2U : 0U) | (missing == 0 ? 4U : 0U) | (allowed ? 8U : 0U)
        );
        w.u8(fl);
        w.varint(line.runtime_ms);
        w.varint(inputs.size());
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            w.varint(i);
            w.bool_val(inputs[i].ready);
            w.varint(inputs[i].available);
            w.varint(inputs[i].missing);
        }
        w.varint(rule_cnt);
        if (!avail.active) write_witness(w, avail);
        if (!run.active) write_witness(w, run);
        w.varint(rule_cnt + missing + (active != kNoSlot ? 1U : 0U));
        if (!avail.active) {
            w.u8(0);
            write_witness(w, avail);
        }
        if (!run.active) {
            w.u8(0);
            write_witness(w, run);
        }
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            if (!inputs[i].ready) {
                w.u8(1);
                w.varint(i);
                w.varint(inputs[i].missing);
            }
        }
        if (active != kNoSlot) w.u8(2);
    }
}

void ProjectionService::write_board_text(Skb3Writer &w, const Runtime &world, Identity space_id) const {
    const Slot sp_slot = world.spaces().find(space_id);
    if (sp_slot == kNoSlot) {
        w.bool_val(false);
        w.varint(space_id);
        return;
    }
    const auto &sp = world.spaces()[sp_slot];
    const auto &sdef = cfg_.space(sp.active_def);
    w.bool_val(true);
    w.varint(space_id);
    w.varint(sdef.uid);
    w.bool_val(space_id == world.current_space());
    w.varint(sdef.width);
    w.varint(sdef.height);
    w.varint(sdef.disabled_mask.size());
    for (const auto pt : sdef.disabled_mask) {
        w.varint(pt.x);
        w.varint(pt.y);
    }
    w.varint(sp.item_count);
    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        const auto loc = world.items().location(s);
        w.varint(world.items().id(s));
        w.varint(world.item_uid(s));
        w.varint(loc.x);
        w.varint(loc.y);
    }
}

void ProjectionService::write_inspect_item(Skb3Writer &w, const Runtime &world, Identity selected_item) const {
    const auto &items = world.items();
    const Slot sel = items.find(selected_item);
    if (sel == kNoSlot) {
        w.u8(1);
        return;
    }
    std::unordered_set<Identity> roots{selected_item};
    const auto &spaces = world.spaces();
    bool added = true;
    while (added) {
        added = false;
        for (Slot sp = spaces.first(); sp != kNoSlot; sp = spaces.next(sp)) {
            if (roots.contains(spaces[sp].owner_id)) {
                for (Slot it = world.first_space_item(sp); it != kNoSlot; it = world.next_space_item(it)) {
                    added = roots.insert(items.id(it)).second || added;
                }
            }
        }
    }
    w.u8(2);
    serakki::skb3::item::state::write(w, world, sel, true);
    w.varint(roots.size() - 1);
    for (Slot item_slot = items.first(); item_slot != kNoSlot; item_slot = items.next(item_slot)) {
        if (items.id(item_slot) != selected_item && roots.contains(items.id(item_slot))) {
            serakki::skb3::item::state::write(w, world, item_slot, true);
        }
    }
    const auto &jobs = world.jobs();
    std::vector<Slot> matched_jobs;
    for (Slot jb = jobs.first(); jb != kNoSlot; jb = jobs.next(jb)) {
        if (roots.contains(items.id(jobs[jb].owner_slot))) matched_jobs.push_back(jb);
    }
    w.varint(matched_jobs.size());
    for (Slot job_slot : matched_jobs) serakki::skb3::job::state::write(w, world, job_slot);

    std::vector<Slot> matched_spaces;
    for (Slot sp = spaces.first(); sp != kNoSlot; sp = spaces.next(sp)) {
        if (roots.contains(spaces[sp].owner_id)) matched_spaces.push_back(sp);
    }
    w.varint(matched_spaces.size());
    for (Slot sp : matched_spaces) {
        const auto &row = spaces[sp];
        w.varint(row.owner_id);
        w.varint(row.creating_def);
        w.varint(row.id);
        w.varint(cfg_.space(row.active_def).uid);
    }
}

} // namespace neon
