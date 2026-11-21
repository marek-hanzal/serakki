// long-file: 666 lines; the Item writers maintain row identity, occupancy, population counts, and owned Inventories together.
#include "world/world.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/counter.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "world/undo_journal.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "location/schema/location.hpp"

#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <utility>
#include <vector>

namespace neon {

using serakki::counter::state::CounterState;
using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;

void World::attach_item_to_world_list(Slot s, Slot prev, Slot next) {
    item_world_prev_[s] = prev;
    item_world_next_[s] = next;
    if (prev == kNoSlot)
        item_world_head_ = s;
    else
        item_world_next_[prev] = s;
    if (next == kNoSlot)
        item_world_tail_ = s;
    else
        item_world_prev_[next] = s;
}

void World::detach_item_from_world_list(Slot s) {
    const Slot prev = item_world_prev_[s];
    const Slot next = item_world_next_[s];
    if (prev == kNoSlot)
        item_world_head_ = next;
    else
        item_world_next_[prev] = next;
    if (next == kNoSlot)
        item_world_tail_ = prev;
    else
        item_world_prev_[next] = prev;
    item_world_prev_[s] = kNoSlot;
    item_world_next_[s] = kNoSlot;
}

void World::attach_item_to_space_lists(Slot s, Slot sp_slot, Slot prev, Slot next) {
    auto &sp = spaces_[sp_slot];
    item_space_prev_[s] = prev;
    item_space_next_[s] = next;
    if (prev == kNoSlot)
        sp.item_head = s;
    else
        item_space_next_[prev] = s;
    if (next == kNoSlot)
        sp.item_tail = s;
    else
        item_space_prev_[next] = s;
    ++sp.item_count;
}

void World::detach_item_from_space_lists(Slot s) {
    const Slot sp_slot = item_space_slot_[s];
    if (sp_slot == kNoSlot) return;
    auto &sp = spaces_[sp_slot];
    const Slot prev = item_space_prev_[s];
    const Slot next = item_space_next_[s];
    if (prev == kNoSlot)
        sp.item_head = next;
    else
        item_space_next_[prev] = next;
    if (next == kNoSlot)
        sp.item_tail = prev;
    else
        item_space_prev_[next] = prev;
    item_space_prev_[s] = kNoSlot;
    item_space_next_[s] = kNoSlot;
    --sp.item_count;
}

void World::place_item_in_grid(Slot s) {
    const Slot sp_slot = item_space_slot_[s];
    if (sp_slot == kNoSlot) return;
    auto &sp = spaces_[sp_slot];
    if (!sp.board_indexed) return;
    const auto &loc = item_loc_[s];
    if (loc.position.x < sp.width && loc.position.y < sp.height) {
        const std::size_t idx = static_cast<std::size_t>(loc.position.y) * sp.width + loc.position.x;
        sp.cells[idx] = s;
        sp.cell_defs[idx] = item_def_[s];
        const std::uint64_t bit = std::uint64_t{1} << loc.position.x;
        if ((sp.occupied_rows[loc.position.y] & bit) == 0) {
            sp.occupied_rows[loc.position.y] |= bit;
            if (cfg_.space(sp.active_def).enabled_rows[loc.position.y] & bit) --sp.empty_count;
        }
    }
}

void World::remove_item_from_grid(Slot s) {
    const Slot sp_slot = item_space_slot_[s];
    if (sp_slot == kNoSlot) return;
    auto &sp = spaces_[sp_slot];
    if (!sp.board_indexed) return;
    const auto &loc = item_loc_[s];
    if (loc.position.x < sp.width && loc.position.y < sp.height) {
        const std::size_t idx = static_cast<std::size_t>(loc.position.y) * sp.width + loc.position.x;
        if (sp.cells[idx] == s) {
            sp.cells[idx] = kNoSlot;
            sp.cell_defs[idx] = kNoDef;
            const std::uint64_t bit = std::uint64_t{1} << loc.position.x;
            sp.occupied_rows[loc.position.y] &= ~bit;
            if (cfg_.space(sp.active_def).enabled_rows[loc.position.y] & bit) ++sp.empty_count;
        }
    }
}

void World::inc_pop_counts(Slot space_slot, DefIdx def_idx) noexcept {
    ++global_count_by_item_[def_idx];
    const auto &groups = cfg_.item(def_idx).sorted_group_idxs;
    for (DefIdx g : groups) ++global_count_by_group_[g];
    if (space_slot != kNoSlot) {
        auto &sp = spaces_[space_slot];
        ++sp.count_by_item[def_idx];
        for (DefIdx g : groups) ++sp.count_by_group[g];
    }
}

void World::dec_pop_counts(Slot space_slot, DefIdx def_idx) noexcept {
    --global_count_by_item_[def_idx];
    const auto &groups = cfg_.item(def_idx).sorted_group_idxs;
    for (DefIdx g : groups) --global_count_by_group_[g];
    if (space_slot != kNoSlot) {
        auto &sp = spaces_[space_slot];
        --sp.count_by_item[def_idx];
        for (DefIdx g : groups) --sp.count_by_group[g];
    }
}

bool World::has_counter(Slot s, DefIdx counter_idx) const noexcept {
    if (counter_idx == kNoDef) return false;
    if (counter_idx < 64) return (item_counter_mask64_[s] & (std::uint64_t{1} << counter_idx)) != 0;
    for (const auto &c : item_counters_[s]) {
        if (c.idx == counter_idx) return true;
    }
    return false;
}

std::optional<CounterVal> World::counter_value(Slot s, DefIdx counter_idx) const noexcept {
    if (counter_idx == kNoDef) return {};
    if (counter_idx < 64 && (item_counter_mask64_[s] & (std::uint64_t{1} << counter_idx)) == 0)
        return {};
    for (const auto &c : item_counters_[s]) {
        if (c.idx == counter_idx) return c.state.value;
    }
    return {};
}

std::optional<CounterState> World::counter_state(Slot s, DefIdx counter_idx) const noexcept {
    if (counter_idx == kNoDef) return {};
    if (counter_idx < 64 && (item_counter_mask64_[s] & (std::uint64_t{1} << counter_idx)) == 0)
        return {};
    for (const auto &c : item_counters_[s]) {
        if (c.idx == counter_idx) return c.state;
    }
    return {};
}

serakki::item::state::ItemState World::read_item_state(Slot item_slot, bool include_hold) const {
    serakki::item::state::ItemState state{};
    state.id = item_id_[item_slot];
    state.revision = item_rev_[item_slot];
    state.hold = include_hold ? item_hold_[item_slot] : 0;
    state.def_uid = cfg_.item(item_def_[item_slot]).uid;
    state.location = item_loc_[item_slot];
    if (item_has_counters_[item_slot]) {
        state.counters.emplace();
        state.counters->reserve(item_counters_[item_slot].size());
        for (const auto &counter : item_counters_[item_slot]) state.counters->push_back({counter.uid, counter.state});
    }
    if (item_has_schedule_[item_slot]) {
        const auto &definition = cfg_.item(item_def_[item_slot]);
        state.schedule.emplace();
        state.schedule->reserve(definition.interval_receipts.size());
        for (std::uint32_t interval_slot = 0; interval_slot < definition.interval_receipts.size(); ++interval_slot) {
            const auto &interval = (*definition.intervals)[definition.interval_receipts[interval_slot]];
            state.schedule->push_back({*interval.uid, item_timer_remaining(item_slot, interval_slot)});
        }
    }
    return state;
}

Slot World::import_item(
    Identity id,
    Identity rev,
    Identity hold,
    DefIdx def_idx,
    BoardLocation loc,
    Slot space_slot,
    bool has_counters,
    ItemCounters counters,
    bool has_schedule,
    ItemDeadlines timer_deadlines
) {
    Slot s = kNoSlot;
    if (!free_item_slots_.empty()) {
        s = free_item_slots_.back();
        free_item_slots_.pop_back();
        ++item_gen_[s];
    } else {
        s = static_cast<Slot>(item_id_.size());
        item_id_.push_back(0);
        item_gen_.push_back(1);
        item_rev_.push_back(0);
        item_def_.push_back(kNoDef);
        item_loc_.push_back({});
        item_space_slot_.push_back(kNoSlot);
        item_hold_.push_back(0);
        item_job_slot_.push_back(kNoSlot);
        item_order_key_.push_back(0);
        item_world_prev_.push_back(kNoSlot);
        item_world_next_.push_back(kNoSlot);
        item_space_prev_.push_back(kNoSlot);
        item_space_next_.push_back(kNoSlot);
        item_counter_mask64_.push_back(0);
        item_has_counters_.push_back(0);
        item_counters_.emplace_back();
        item_has_schedule_.push_back(0);
        item_timer_fault_.push_back(0);
        item_timer_dirty_.push_back(0);
        item_timer_deadlines_.emplace_back();
    }

    item_id_[s] = id;
    item_rev_[s] = rev;
    item_def_[s] = def_idx;
    item_loc_[s] = loc;
    item_space_slot_[s] = space_slot;
    item_hold_[s] = hold;
    item_job_slot_[s] = kNoSlot;
    item_order_key_[s] = next_order_key_++;

    std::uint64_t mask = 0;
    for (const auto &c : counters) {
        if (c.idx != kNoDef && c.idx < 64) mask |= (std::uint64_t{1} << c.idx);
    }
    item_counter_mask64_[s] = mask;
    item_has_counters_[s] = has_counters ? 1 : 0;
    item_counters_[s] = std::move(counters);
    item_has_schedule_[s] = has_schedule ? 1 : 0;
    item_timer_fault_[s] = 0;
    item_timer_dirty_[s] = 0;
    item_timer_deadlines_[s] = std::move(timer_deadlines);

    item_by_id_.insert_or_assign(id, s);
    attach_item_to_world_list(s, item_world_tail_, kNoSlot);
    if (space_slot != kNoSlot) {
        attach_item_to_space_lists(s, space_slot, spaces_[space_slot].item_tail, kNoSlot);
        place_item_in_grid(s);
    }
    inc_pop_counts(space_slot, def_idx);
    ++live_item_count_;
    return s;
}

Slot World::spawn_item(DefIdx def_idx, Slot space_slot, std::uint64_t x, std::uint64_t y) {
    const auto &def = cfg_.item(def_idx);
    const Identity id = next_identity();
    const Identity rev = next_identity();

    ItemCounters counters;
    const bool has_counters = !def.initial_counters.empty();
    if (has_counters) {
        counters.reserve(static_cast<std::uint32_t>(def.initial_counters.size()));
        for (const auto &ic : def.initial_counters) {
            counters.push_back({ic.counter.uid, ic.counter.idx, ic.state});
        }
        if (!def.initial_counters_valid) mark_needs_admission();
    }

    const bool has_sched = def.intervals && !def.intervals->empty();
    ItemDeadlines deadlines;
    if (has_sched) {
        // Items spawned during Phase 2 (before timer_timeline_ms advances) receive +kStepMs offset
        // so they earn zero retroactive time during this step.
        const std::uint64_t base_tl =
            hdr_.step_phase == StepPhase::jobs ? (hdr_.timer_timeline_ms + kStepMs) : hdr_.timer_timeline_ms;
        deadlines.resize(static_cast<std::uint32_t>(def.interval_receipts.size()), 0);
        for (std::uint32_t rslot = 0; rslot < def.interval_receipts.size(); ++rslot) {
            const auto &iv = (*def.intervals)[def.interval_receipts[rslot]];
            const std::uint64_t period = iv.period_ms ? *iv.period_ms : 0;
            deadlines[rslot] = base_tl + period;
        }
        if (def.intervals_faulty) mark_needs_admission();
    }

    const BoardLocation loc{spaces_[space_slot].id, {x, y}};
    const Slot s = import_item(
        id, rev, 0, def_idx, loc, space_slot, has_counters, std::move(counters), has_sched, std::move(deadlines)
    );
    if (has_sched) activate_item_timers(s);

    UndoEntry e{};
    e.op = UndoOp::create_item;
    e.slot = s;
    e.p.snap.idx = kNoSnap;
    log_entry(e);
    dirty_ = true;
    return s;
}

DestroyedItemSnap World::snapshot_item_for_undo(Slot s) const {
    return {
        s,
        item_id_[s],
        item_gen_[s],
        item_rev_[s],
        item_def_[s],
        item_loc_[s],
        item_space_slot_[s],
        item_hold_[s],
        item_order_key_[s],
        item_world_prev_[s],
        item_world_next_[s],
        item_space_prev_[s],
        item_space_next_[s],
        item_has_counters_[s] != 0,
        item_counters_[s],
        item_has_schedule_[s] != 0,
        item_timer_fault_[s] != 0,
        item_timer_deadlines_[s],
    };
}

void World::destroy_item_leaf(Slot s, bool defer_free) {
    if (item_has_schedule_[s]) deactivate_item_timers(s);
    remove_item_from_grid(s);
    dec_pop_counts(item_space_slot_[s], item_def_[s]);
    detach_item_from_space_lists(s);
    detach_item_from_world_list(s);
    item_by_id_.erase(item_id_[s]);
    item_id_[s] = 0;
    item_hold_[s] = 0;
    item_job_slot_[s] = kNoSlot;
    item_space_slot_[s] = kNoSlot;
    item_counter_mask64_[s] = 0;
    item_has_counters_[s] = 0;
    item_counters_[s].clear();
    item_has_schedule_[s] = 0;
    item_timer_fault_[s] = 0;
    item_timer_deadlines_[s].clear();
    --live_item_count_;
    if (tx_depth_ > 0) {
        if (defer_free) deferred_free_items_.push_back(s);
    } else {
        free_item_slots_.push_back(s);
    }
}

void World::restore_item_from_snap(const DestroyedItemSnap &snap) {
    const Slot s = snap.slot;
    item_id_[s] = snap.id;
    item_gen_[s] = snap.gen;
    item_rev_[s] = snap.rev;
    item_def_[s] = snap.def_idx;
    item_loc_[s] = snap.loc;
    item_space_slot_[s] = snap.space_slot;
    item_hold_[s] = snap.hold;
    item_job_slot_[s] = kNoSlot;
    item_order_key_[s] = snap.order_key;
    item_has_counters_[s] = snap.has_counters_field ? 1 : 0;
    item_counters_[s] = snap.counters;
    std::uint64_t mask = 0;
    for (const auto &c : snap.counters) {
        if (c.idx != kNoDef && c.idx < 64) mask |= (std::uint64_t{1} << c.idx);
    }
    item_counter_mask64_[s] = mask;
    item_has_schedule_[s] = snap.has_schedule ? 1 : 0;
    item_timer_fault_[s] = 0;
    item_timer_deadlines_[s] = snap.timer_deadlines;

    item_by_id_.insert_or_assign(snap.id, s);
    attach_item_to_world_list(s, snap.world_prev, snap.world_next);
    if (snap.space_slot != kNoSlot) {
        attach_item_to_space_lists(s, snap.space_slot, snap.space_prev, snap.space_next);
        place_item_in_grid(s);
    }
    inc_pop_counts(snap.space_slot, snap.def_idx);
    ++live_item_count_;
    if (snap.has_schedule) activate_item_timers(s);
}

void World::retire_item_into(Slot root_slot, RetireReport &report, DefUid home_uid) {
    if (item_id_[root_slot] == 0) return;

    const Identity id = item_id_[root_slot];
    const DefUid def_uid = cfg_.item(item_def_[root_slot]).uid;
    const BoardLocation loc = item_loc_[root_slot];
    report.items.push_back(read_item_state(root_slot, true));
    report.item_orders.push_back(item_order_key_[root_slot]);
    const Slot jslot = item_job_slot_[root_slot];
    if (jslot != kNoSlot) {
        const auto &jr = jobs_[jslot];
        report.aborted_jobs.push_back({loc.space, jr.id, id, def_uid, jr.recipe_uid});
        erase_job(jslot);
    }
    SmallVec<Slot, 4> owned_spaces;
    if (!owned_spaces_by_owner_.empty()) {
        if (const auto *list = owned_spaces_by_owner_.find(id)) {
            for (Slot sp = list->head; sp != kNoSlot; sp = spaces_[sp].owner_next) {
                owned_spaces.push_back(sp);
            }
        }
    }
    if (tx_depth_ > 0 && !rewinding_) {
        const auto snap_idx = static_cast<std::uint32_t>(undo_item_snaps_.size());
        undo_item_snaps_.push_back(snapshot_item_for_undo(root_slot));
        UndoEntry e{};
        e.op = UndoOp::destroy_item;
        e.slot = root_slot;
        e.p.snap.idx = snap_idx;
        log_entry(e);
    }
    destroy_item_leaf(root_slot, true);
    for (Slot sp : owned_spaces) {
        if (spaces_[sp].alive) destroy_space_into(sp, report, home_uid);
    }
    dirty_ = true;
}

RetireReport World::retire_item_tree(Slot root_slot, DefUid home_uid) {
    RetireReport report{};
    retire_item_into(root_slot, report, home_uid);
    // Root item stays first; sort all descendant removals once in World row order (`item_order_key_`).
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

void World::relocate_item(Slot s, Slot new_space_slot, std::uint64_t nx, std::uint64_t ny, bool bump_rev) {
    const Slot old_sp = item_space_slot_[s];
    const auto old_loc = item_loc_[s];

    if (old_sp == new_space_slot && old_loc.position.x <= UINT32_MAX && old_loc.position.y <= UINT32_MAX &&
        nx <= UINT32_MAX && ny <= UINT32_MAX) {
        const Identity next_rev = bump_rev ? next_identity() : 0;
        if (tx_depth_ > 0 && !rewinding_) {
            UndoEntry e{};
            e.op = UndoOp::move_same_space;
            e.flags = bump_rev ? 1U : 0U;
            e.slot = s;
            e.p.move_same.rev = item_rev_[s];
            e.p.move_same.x = static_cast<std::uint32_t>(old_loc.position.x);
            e.p.move_same.y = static_cast<std::uint32_t>(old_loc.position.y);
            undo_log_.push_back(e);
        }
        remove_item_from_grid(s);
        item_loc_[s].position.x = nx;
        item_loc_[s].position.y = ny;
        place_item_in_grid(s);
        if (bump_rev) item_rev_[s] = next_rev;
        dirty_ = true;
        return;
    }

    const Slot old_prev = item_space_prev_[s];
    const Slot old_next = item_space_next_[s];
    if (tx_depth_ > 0 && !rewinding_) {
        const auto snap_idx = static_cast<std::uint32_t>(undo_move_snaps_.size());
        undo_move_snaps_.push_back({old_sp, old_prev, old_next, old_loc.position.x, old_loc.position.y});
        UndoEntry e{};
        e.op = UndoOp::move_cross_space;
        e.slot = s;
        e.p.snap.idx = snap_idx;
        undo_log_.push_back(e);
    }

    remove_item_from_grid(s);
    if (old_sp != new_space_slot) {
        dec_pop_counts(old_sp, item_def_[s]);
        detach_item_from_space_lists(s);
        item_space_slot_[s] = new_space_slot;
        item_loc_[s].space = spaces_[new_space_slot].id;
        // Insert in ascending item_order_key_ to preserve exact World row order in the destination space!
        const std::uint64_t key = item_order_key_[s];
        const Slot tail = spaces_[new_space_slot].item_tail;
        Slot next = kNoSlot;
        Slot prev = tail;
        if (tail != kNoSlot && item_order_key_[tail] > key) {
            next = spaces_[new_space_slot].item_head;
            while (next != kNoSlot && item_order_key_[next] < key) next = item_space_next_[next];
            prev = (next == kNoSlot) ? tail : item_space_prev_[next];
        }
        attach_item_to_space_lists(s, new_space_slot, prev, next);
        inc_pop_counts(new_space_slot, item_def_[s]);
    }
    item_loc_[s].position.x = nx;
    item_loc_[s].position.y = ny;
    place_item_in_grid(s);
    if (bump_rev) (void)revise_item(s);
    dirty_ = true;
}

void World::swap_item_cells(Slot a, Slot b) {
    remove_item_from_grid(a);
    remove_item_from_grid(b);
    std::swap(item_loc_[a], item_loc_[b]);
    place_item_in_grid(a);
    place_item_in_grid(b);
}

void World::swap_items(Slot a, Slot b) {
    if (a == b || item_space_slot_[a] != item_space_slot_[b])
        throw std::logic_error("Swap requires two distinct Items in the same Board.");
    const Identity rev_a = next_identity();
    const Identity rev_b = next_identity();
    log_entry({.op = UndoOp::item_swap, .slot = a, .p = {b, item_rev_[a], item_rev_[b]}});
    swap_item_cells(a, b);
    item_rev_[a] = rev_a;
    item_rev_[b] = rev_b;
    dirty_ = true;
}

Identity World::revise_item(Slot s) {
    const Identity next = next_identity();
    if (tx_depth_ > 0 && !rewinding_) {
        UndoEntry e{};
        e.op = UndoOp::item_rev;
        e.slot = s;
        e.p.u64.a = item_rev_[s];
        undo_log_.push_back(e);
    }
    item_rev_[s] = next;
    dirty_ = true;
    return next;
}

Identity World::hold_item(Slot s) {
    const Identity h = next_identity();
    if (tx_depth_ > 0 && !rewinding_) {
        UndoEntry e{};
        e.op = UndoOp::item_hold;
        e.slot = s;
        e.p.u64.a = item_hold_[s];
        undo_log_.push_back(e);
    }
    item_hold_[s] = h;
    dirty_ = true;
    return h;
}

void World::release_hold(Slot s) {
    if (item_hold_[s] == 0) return;
    if (tx_depth_ > 0 && !rewinding_) {
        UndoEntry e{};
        e.op = UndoOp::item_hold;
        e.slot = s;
        e.p.u64.a = item_hold_[s];
        undo_log_.push_back(e);
    }
    item_hold_[s] = 0;
    dirty_ = true;
}

std::optional<std::pair<CounterState, CounterState>>
World::apply_counter_delta(Slot s, DefIdx counter_idx, CounterVal delta) {
    if (counter_idx == kNoDef) return {};
    if (counter_idx < 64 && (item_counter_mask64_[s] & (std::uint64_t{1} << counter_idx)) == 0)
        return {};
    auto &vec = item_counters_[s];
    const std::uint32_t n = vec.size();
    ItemCounterEntry *entries = vec.data();
    for (std::uint32_t i = 0; i < n; ++i) {
        if (entries[i].idx == counter_idx) {
            const CounterState before = entries[i].state;
            CounterState after = before;
            after.value = before.bounds.apply(before.value, delta);
            if (after == before) return std::pair{before, after};
            const bool record_undo = tx_depth_ > 0 && !rewinding_;
            const auto index = record_undo ? UndoEntry::checked_index(i) : std::uint16_t{0};
            const Identity next_rev = next_identity();
            if (record_undo) {
                undo_log_.push_back({
                    .op = UndoOp::item_counter_set,
                    .flags = 1U,
                    .aux16 = index,
                    .slot = s,
                    .p = {before, item_rev_[s]},
                });
            }
            entries[i].state = after;
            item_rev_[s] = next_rev;
            dirty_ = true;
            return std::pair{before, after};
        }
    }
    return {};
}

void World::set_or_add_counter(Slot s, DefUid uid, DefIdx counter_idx, CounterState st) {
    auto &vec = item_counters_[s];
    std::uint32_t pos = 0;
    while (pos < vec.size() && vec[pos].uid < uid) ++pos;
    if (pos < vec.size() && vec[pos].uid == uid) {
        if (vec[pos].state == st) return;
        if (tx_depth_ > 0 && !rewinding_) {
            undo_log_.push_back({
                .op = UndoOp::item_counter_set,
                .aux16 = UndoEntry::checked_index(pos),
                .slot = s,
                .p = {vec[pos].state, 0},
            });
        }
        vec[pos].state = st;
        dirty_ = true;
        return;
    }
    const bool old_has = item_has_counters_[s] != 0;
    if (tx_depth_ > 0 && !rewinding_) {
        UndoEntry e{};
        e.op = UndoOp::item_counter_add;
        e.aux16 = UndoEntry::checked_index(pos);
        e.slot = s;
        e.p.snap.idx = static_cast<std::uint32_t>(undo_counter_adds_.size());
        undo_counter_adds_.push_back({uid, counter_idx, st, false, old_has});
        undo_log_.push_back(e);
    }
    vec.insert_at(pos, ItemCounterEntry{uid, counter_idx, st});
    if (counter_idx != kNoDef && counter_idx < 64)
        item_counter_mask64_[s] |= (std::uint64_t{1} << counter_idx);
    item_has_counters_[s] = 1;
    dirty_ = true;
}

} // namespace neon
