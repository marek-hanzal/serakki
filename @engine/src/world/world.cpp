// long-file: 750 lines; the World journal restores canonical values, defers wheel horizon rebucketing, and maintains spatial queries.
#include "world/world.hpp"

#include "error/failure.hpp"
#include "world/undo_journal.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "location/schema/location.hpp"

#include <algorithm>
#include <bit>
#include <cstdlib>
#include <utility>
#include <array>
#include <string>

namespace neon {

using serakki::identity::Identity;

World::World(const Config &config)
    : cfg_(config),
      global_count_by_item_(config.items().size(), 0),
      global_count_by_group_(config.group_uids().size(), 0) {
    undo_log_.reserve(256);
    scratch_wheel_.reserve(128);
}

Identity World::next_identity() {
    if (id_cursor_ >= kMaxSafeInt)
        throw Failure(WireErrorCode::invalid_runtime, "Runtime identity cursor exhausted.");
    return ++id_cursor_;
}

UndoWatermarks World::begin_tx() noexcept {
    ++tx_depth_;
    return undo_watermarks();
}

void World::flush_deferred_frees() noexcept {
    auto flush = [](std::vector<Slot> &deferred, std::vector<Slot> &free_list, auto is_dead) {
        if (deferred.empty()) return;
        if (deferred.size() > 1) {
            std::ranges::sort(deferred);
            deferred.erase(std::ranges::unique(deferred).begin(), deferred.end());
        }
        for (Slot s : deferred) {
            if (is_dead(s)) free_list.push_back(s);
        }
        deferred.clear();
    };
    flush(deferred_free_items_, free_item_slots_, [&](Slot s) { return item_id_[s] == 0; });
    flush(deferred_free_spaces_, free_space_slots_, [&](Slot s) { return !spaces_[s].alive; });
    flush(deferred_free_jobs_, free_job_slots_, [&](Slot s) { return !jobs_[s].alive; });
}

void World::commit_tx() noexcept {
    if (tx_depth_ == 0) return;
    --tx_depth_;
    if (tx_depth_ == 0) {
        undo_log_.clear();
        undo_headers_.clear();
        undo_atmos_.clear();
        undo_item_snaps_.clear();
        undo_space_snaps_.clear();
        undo_job_snaps_.clear();
        undo_move_snaps_.clear();
        undo_counter_adds_.clear();
        flush_deferred_frees();
    }
}

void World::rollback_tx(UndoWatermarks marks) {
    if (undo_log_.size() > marks.log) {
        rewinding_ = true;
        for (std::size_t i = undo_log_.size(); i-- > marks.log;) {
            toggle_entry<ToggleMode::rollback>(undo_log_[i]);
        }
        flush_deferred_wheels();
        undo_log_.resize(marks.log);
        undo_headers_.resize(marks.headers);
        undo_atmos_.resize(marks.atmos);
        undo_item_snaps_.resize(marks.items);
        undo_space_snaps_.resize(marks.spaces);
        undo_job_snaps_.resize(marks.jobs);
        undo_move_snaps_.resize(marks.moves);
        undo_counter_adds_.resize(marks.counter_adds);
        rewinding_ = false;
    }
    if (tx_depth_ > 0) --tx_depth_;
    if (tx_depth_ == 0) {
        undo_log_.clear();
        undo_headers_.clear();
        undo_atmos_.clear();
        undo_item_snaps_.clear();
        undo_space_snaps_.clear();
        undo_job_snaps_.clear();
        undo_move_snaps_.clear();
        undo_counter_adds_.clear();
        flush_deferred_frees();
    }
}

void World::rewind_range(std::size_t from, std::size_t to) {
    rewinding_ = true;
    for (std::size_t i = from; i-- > to;) {
        toggle_entry<ToggleMode::rewind>(undo_log_[i]);
    }
    flush_deferred_wheels();
    ++rewind_depth_;
    rewind_pos_ = to;
    rewinding_ = false;
}

void World::replay_range(std::size_t from, std::size_t to, RewindSnapMarks snap_marks) {
    rewinding_ = true;
    for (std::size_t i = from; i < to; ++i) {
        toggle_entry<ToggleMode::replay>(undo_log_[i], &snap_marks);
    }
    flush_deferred_wheels();
    undo_item_snaps_.resize(snap_marks.items);
    undo_space_snaps_.resize(snap_marks.spaces);
    undo_job_snaps_.resize(snap_marks.jobs);
    rewind_pos_ = to;
    --rewind_depth_;
    rewinding_ = false;
}

void World::flush_deferred_wheels() {
    const bool timer_h_changed = (hdr_.timer_timeline_ms / kStepMs) != timer_wheel_.horizon();
    if (!dirty_timer_slots_.empty()) {
        for (Slot s : dirty_timer_slots_) {
            item_timer_dirty_[s] = 0;
            if (item_id_[s] == 0 || !item_has_schedule_[s] || item_timer_fault_[s]) continue;
            const auto &dls = item_timer_deadlines_[s];
            if (dls.empty()) continue;
            std::uint64_t earliest = dls[0];
            for (std::size_t i = 1; i < dls.size(); ++i) {
                if (dls[i] < earliest) earliest = dls[i];
            }
            if (timer_h_changed)
                timer_wheel_.set_deadline_deferred(s, earliest);
            else
                timer_wheel_.rekey(s, earliest);
        }
        dirty_timer_slots_.clear();
    }
    if (timer_h_changed) timer_wheel_.reset_horizon(hdr_.timer_timeline_ms);

    const bool job_h_changed = (hdr_.job_timeline_ms / kStepMs) != job_wheel_.horizon();
    if (!dirty_job_slots_.empty()) {
        for (Slot s : dirty_job_slots_) {
            auto &j = jobs_[s];
            j.wheel_dirty = false;
            if (!j.alive || j.conditional) continue;
            if (job_h_changed)
                job_wheel_.set_deadline_deferred(s, j.deadline_ms);
            else
                job_wheel_.rekey(s, j.deadline_ms);
        }
        dirty_job_slots_.clear();
    }
    if (job_h_changed) job_wheel_.reset_horizon(hdr_.job_timeline_ms);
}

void World::log_entry(UndoEntry e) {
    if (tx_depth_ > 0 && !rewinding_) undo_log_.push_back(e);
}

void World::log_header() {
    if (tx_depth_ > 0 && !rewinding_) {
        const auto idx = static_cast<std::uint32_t>(undo_headers_.size());
        undo_headers_.push_back(hdr_);
        UndoEntry e{};
        e.op = UndoOp::header;
        e.p.snap.idx = idx;
        undo_log_.push_back(e);
    }
}

void World::set_time(Clock t) {
    if (hdr_.time == t) return;
    log_header();
    hdr_.time = t;
    dirty_ = true;
}

void World::set_entry_seen(bool v) {
    if (hdr_.entry_seen == v) return;
    log_header();
    hdr_.entry_seen = v;
    dirty_ = true;
}

void World::set_cheats(bool ever_enabled, bool speed_up) {
    if (hdr_.cheats_ever_enabled == ever_enabled && hdr_.speed_up == speed_up) return;
    log_header();
    hdr_.cheats_ever_enabled = ever_enabled;
    hdr_.speed_up = speed_up;
    dirty_ = true;
}

void World::set_current_space(Identity space) {
    if (hdr_.current_space == space) return;
    log_header();
    hdr_.current_space = space;
    dirty_ = true;
}

void World::set_previous_space(Identity space) {
    if (hdr_.previous_space == space) return;
    log_header();
    hdr_.previous_space = space;
    dirty_ = true;
}

void World::set_playlist(DefUid uid) {
    if (hdr_.playlist_uid == uid) return;
    log_header();
    hdr_.playlist_uid = uid;
    dirty_ = true;
}

void World::set_has_atmosphere_map(bool v) {
    if (hdr_.has_atmosphere_map == v) return;
    log_header();
    hdr_.has_atmosphere_map = v;
}

Identity World::begin_step() {
    log_header();
    hdr_.time = hdr_.time.next_step();
    hdr_.step_cutoff = id_cursor_;
    hdr_.step_phase = StepPhase::jobs;
    hdr_.timer_frontier = 0;
    dirty_ = true;
    return hdr_.step_cutoff;
}

void World::advance_job_timeline() {
    log_header();
    hdr_.job_timeline_ms += kStepMs;
    dirty_ = true;
}

void World::begin_intervals() {
    log_header();
    hdr_.step_phase = StepPhase::intervals;
    hdr_.timer_timeline_ms += kStepMs;
    hdr_.timer_frontier = 0;
    dirty_ = true;
}

void World::begin_atmospheres() {
    log_header();
    hdr_.step_phase = StepPhase::atmospheres;
    hdr_.timer_frontier = hdr_.step_cutoff;
}

void World::finish_step() {
    log_header();
    hdr_.step_phase = StepPhase::idle;
    hdr_.step_cutoff = 0;
    hdr_.timer_frontier = 0;
}

void World::mark_needs_admission() {
    if (hdr_.needs_admission) return;
    log_header();
    hdr_.needs_admission = true;
}

void World::clear_needs_admission() {
    if (!hdr_.needs_admission) return;
    log_header();
    hdr_.needs_admission = false;
}

template <World::ToggleMode Mode>
void World::toggle_entry(UndoEntry &e, const RewindSnapMarks *replay_marks) {
    constexpr bool kRollback = (Mode == ToggleMode::rollback);
    constexpr bool kReplay = (Mode == ToggleMode::replay);
    switch (e.op) {
    case UndoOp::header: {
        if constexpr (kRollback) {
            hdr_ = undo_headers_[e.p.snap.idx];
        } else {
            std::swap(hdr_, undo_headers_[e.p.snap.idx]);
        }
        return;
    }
    case UndoOp::timer_frontier: {
        if constexpr (kRollback) {
            hdr_.timer_frontier = e.p.u64.a;
        } else {
            std::swap(hdr_.timer_frontier, e.p.u64.a);
        }
        return;
    }
    case UndoOp::create_space: {
        if constexpr (kRollback) {
            destroy_space_leaf(e.slot, true);
            return;
        } else {
            if (e.p.snap.idx == kNoSnap) {
                e.p.snap.idx = static_cast<std::uint32_t>(undo_space_snaps_.size());
                undo_space_snaps_.push_back(snapshot_space_for_undo(e.slot));
            } else {
                undo_space_snaps_[e.p.snap.idx] = snapshot_space_for_undo(e.slot);
            }
            destroy_space_leaf(e.slot, false);
            e.op = UndoOp::destroy_space;
            return;
        }
    }
    case UndoOp::destroy_space: {
        const auto snap = undo_space_snaps_[e.p.snap.idx];
        restore_space_from_snap(snap);
        if constexpr (!kRollback) {
            e.op = UndoOp::create_space;
            e.slot = snap.slot;
            if constexpr (kReplay) {
                if (replay_marks && e.p.snap.idx >= replay_marks->spaces) e.p.snap.idx = kNoSnap;
            }
        }
        return;
    }
    case UndoOp::space_active_def: {
        auto &sp = spaces_[e.slot];
        const DefIdx cur = sp.active_def;
        sp.active_def = e.p.snap.idx;
        if constexpr (!kRollback) e.p.snap.idx = cur;
        rebuild_space_grid(e.slot);
        return;
    }
    case UndoOp::space_index_mode: {
        auto &sp = spaces_[e.slot];
        sp.board_indexed = !sp.board_indexed;
        // The unindexed draft keeps the grid at the transition mark.
        if (sp.board_indexed) rebuild_space_grid(e.slot);
        return;
    }
    case UndoOp::space_atmo: {
        auto &sp = spaces_[e.slot];
        const SpaceAtmoState cur = sp.atmo;
        const SpaceAtmoState target = undo_atmos_[e.p.snap.idx];
        if constexpr (!kRollback) undo_atmos_[e.p.snap.idx] = cur;
        if (cur.present && !target.present) unlink_atmo_order(e.slot);
        if (cur.from_uid != 0 && target.from_uid == 0) unlink_trans_list(e.slot);
        sp.atmo = target;
        if (!cur.present && target.present) link_atmo_order(e.slot);
        if (cur.from_uid == 0 && target.from_uid != 0) link_trans_list(e.slot);
        return;
    }
    case UndoOp::create_item: {
        if constexpr (kRollback) {
            destroy_item_leaf(e.slot, true);
            return;
        } else {
            if (e.p.snap.idx == kNoSnap) {
                e.p.snap.idx = static_cast<std::uint32_t>(undo_item_snaps_.size());
                undo_item_snaps_.push_back(snapshot_item_for_undo(e.slot));
            } else {
                undo_item_snaps_[e.p.snap.idx] = snapshot_item_for_undo(e.slot);
            }
            destroy_item_leaf(e.slot, false);
            e.op = UndoOp::destroy_item;
            return;
        }
    }
    case UndoOp::destroy_item: {
        const auto &snap = undo_item_snaps_[e.p.snap.idx];
        restore_item_from_snap(snap);
        if constexpr (!kRollback) {
            e.op = UndoOp::create_item;
            e.slot = snap.slot;
            if constexpr (kReplay) {
                if (replay_marks && e.p.snap.idx >= replay_marks->items) e.p.snap.idx = kNoSnap;
            }
        }
        return;
    }
    case UndoOp::move_same_space: {
        const Slot s = e.slot;
        const auto cur_x = static_cast<std::uint32_t>(item_loc_[s].position.x);
        const auto cur_y = static_cast<std::uint32_t>(item_loc_[s].position.y);
        remove_item_from_grid(s);
        item_loc_[s].position.x = e.p.move_same.x;
        item_loc_[s].position.y = e.p.move_same.y;
        place_item_in_grid(s);
        if constexpr (kRollback) {
            if (e.flags & 1U) item_rev_[s] = e.p.move_same.rev;
        } else {
            e.p.move_same.x = cur_x;
            e.p.move_same.y = cur_y;
            if (e.flags & 1U) std::swap(item_rev_[s], e.p.move_same.rev);
        }
        return;
    }
    case UndoOp::move_cross_space: {
        const Slot s = e.slot;
        auto &snap = undo_move_snaps_[e.p.snap.idx];
        const Slot cur_sp = item_space_slot_[s];
        const std::uint64_t cur_x = item_loc_[s].position.x;
        const std::uint64_t cur_y = item_loc_[s].position.y;
        const Slot cur_prev = item_space_prev_[s];
        const Slot cur_next = item_space_next_[s];

        remove_item_from_grid(s);
        if (cur_sp != snap.old_sp) {
            dec_pop_counts(cur_sp, item_def_[s]);
            detach_item_from_space_lists(s);
            item_space_slot_[s] = snap.old_sp;
            item_loc_[s].space = spaces_[snap.old_sp].id;
            attach_item_to_space_lists(s, snap.old_sp, snap.old_prev, snap.old_next);
            inc_pop_counts(snap.old_sp, item_def_[s]);
        }
        item_loc_[s].position.x = snap.old_x;
        item_loc_[s].position.y = snap.old_y;
        place_item_in_grid(s);

        if constexpr (!kRollback) {
            snap.old_sp = cur_sp;
            snap.old_x = cur_x;
            snap.old_y = cur_y;
            snap.old_prev = cur_prev;
            snap.old_next = cur_next;
        }
        return;
    }
    case UndoOp::item_swap: {
        auto &swap = e.p.item_swap;
        swap_item_cells(e.slot, swap.other);
        if constexpr (kRollback) {
            item_rev_[e.slot] = swap.rev;
            item_rev_[swap.other] = swap.other_rev;
        } else {
            std::swap(item_rev_[e.slot], swap.rev);
            std::swap(item_rev_[swap.other], swap.other_rev);
        }
        return;
    }
    case UndoOp::item_rev: {
        if constexpr (kRollback) {
            item_rev_[e.slot] = e.p.u64.a;
        } else {
            std::swap(item_rev_[e.slot], e.p.u64.a);
        }
        return;
    }
    case UndoOp::item_hold: {
        if constexpr (kRollback) {
            item_hold_[e.slot] = e.p.u64.a;
        } else {
            std::swap(item_hold_[e.slot], e.p.u64.a);
        }
        return;
    }
    case UndoOp::item_counter_set: {
        if constexpr (kRollback) {
            item_counters_[e.slot][e.aux16].state = e.p.counter_rev.state;
            if (e.flags & 1U) item_rev_[e.slot] = e.p.counter_rev.rev;
        } else {
            std::swap(item_counters_[e.slot][e.aux16].state, e.p.counter_rev.state);
            if (e.flags & 1U) std::swap(item_rev_[e.slot], e.p.counter_rev.rev);
        }
        return;
    }
    case UndoOp::item_counter_add: {
        auto &vec = item_counters_[e.slot];
        auto &snap = undo_counter_adds_[e.p.snap.idx];
        if (!snap.present) {
            const auto entry = vec[e.aux16];
            vec.erase_at(e.aux16);
            if (entry.idx != kNoDef && entry.idx < 64)
                item_counter_mask64_[e.slot] &= ~(std::uint64_t{1} << entry.idx);
            const bool cur_has = item_has_counters_[e.slot] != 0;
            item_has_counters_[e.slot] = snap.old_has_counters ? 1 : 0;
            if constexpr (!kRollback) {
                snap.uid = entry.uid;
                snap.idx = entry.idx;
                snap.state = entry.state;
                snap.old_has_counters = cur_has;
                snap.present = true;
            }
        } else {
            vec.insert_at(e.aux16, ItemCounterEntry{snap.uid, snap.idx, snap.state});
            if (snap.idx != kNoDef && snap.idx < 64)
                item_counter_mask64_[e.slot] |= (std::uint64_t{1} << snap.idx);
            const bool cur_has = item_has_counters_[e.slot] != 0;
            item_has_counters_[e.slot] = snap.old_has_counters ? 1 : 0;
            if constexpr (!kRollback) {
                snap.old_has_counters = cur_has;
                snap.present = false;
            }
        }
        return;
    }
    case UndoOp::item_timer_set: {
        if constexpr (kRollback) {
            item_timer_deadlines_[e.slot][e.aux16] = e.p.u64.a;
        } else {
            std::swap(item_timer_deadlines_[e.slot][e.aux16], e.p.u64.a);
        }
        if (!item_timer_dirty_[e.slot]) {
            item_timer_dirty_[e.slot] = 1;
            dirty_timer_slots_.push_back(e.slot);
        }
        return;
    }
    case UndoOp::create_job: {
        const Slot s = e.slot;
        const auto &j = jobs_[s];
        if constexpr (!kRollback) {
            const DestroyedJobSnap snap{
                s,
                j.id,
                j.owner_slot,
                j.recipe_idx,
                j.recipe_uid,
                j.duration_ms,
                j.remaining_ms,
                j.deadline_ms,
                j.conditional,
                j.ready,
                j.prev,
                j.next,
            };
            if (e.p.snap.idx == kNoSnap) {
                e.p.snap.idx = static_cast<std::uint32_t>(undo_job_snaps_.size());
                undo_job_snaps_.push_back(snap);
            } else {
                undo_job_snaps_[e.p.snap.idx] = snap;
            }
            e.op = UndoOp::destroy_job;
        }
        job_by_id_.erase(j.id);
        if (j.owner_slot != kNoSlot && item_job_slot_[j.owner_slot] == s) item_job_slot_[j.owner_slot] = kNoSlot;
        unlink_job_list(s);
        if (j.conditional)
            unlink_cond_job_list(s);
        else
            job_wheel_.erase(s);
        jobs_[s].alive = false;
        --job_count_;
        if constexpr (kRollback) deferred_free_jobs_.push_back(s);
        return;
    }
    case UndoOp::destroy_job: {
        const auto &snap = undo_job_snaps_[e.p.snap.idx];
        const Slot s = snap.slot;
        auto &j = jobs_[s];
        j.id = snap.id;
        j.owner_slot = snap.owner_slot;
        j.owner_id = snap.owner_slot != kNoSlot ? item_id_[snap.owner_slot] : 0;
        j.recipe_idx = snap.recipe_idx;
        j.recipe_uid = snap.recipe_uid;
        j.duration_ms = snap.duration_ms;
        j.remaining_ms = snap.remaining_ms;
        j.deadline_ms = snap.deadline_ms;
        j.conditional = snap.conditional;
        j.ready = snap.ready;
        j.alive = true;
        job_by_id_.insert_or_assign(j.id, s);
        if (j.owner_slot != kNoSlot) item_job_slot_[j.owner_slot] = s;
        link_job_list(s, snap.prev, snap.next);
        if (j.conditional)
            link_cond_job_list(s);
        else
            job_wheel_.insert(s, j.deadline_ms);
        ++job_count_;
        if constexpr (!kRollback) {
            e.op = UndoOp::create_job;
            e.slot = s;
            if constexpr (kReplay) {
                if (replay_marks && e.p.snap.idx >= replay_marks->jobs) e.p.snap.idx = kNoSnap;
            }
        }
        return;
    }
    case UndoOp::job_clock: {
        auto &j = jobs_[e.slot];
        if constexpr (kRollback) {
            j.remaining_ms = e.p.u64.a;
            j.deadline_ms = e.p.u64.b;
            j.ready = (e.flags & 1U) != 0;
        } else {
            std::swap(j.remaining_ms, e.p.u64.a);
            std::swap(j.deadline_ms, e.p.u64.b);
            const bool old_ready = (e.flags & 1U) != 0;
            e.flags = j.ready ? 1U : 0U;
            j.ready = old_ready;
        }
        if (!j.conditional && !j.wheel_dirty) {
            j.wheel_dirty = true;
            dirty_job_slots_.push_back(e.slot);
        }
        return;
    }
    }
}

std::uint64_t World::count_population(
    const Selector &sel,
    Reach reach,
    serakki::board::location::Location origin,
    std::uint64_t stop_at
) const noexcept {
    // O(1) world-wide query ("spaces")!
    if (reach == Reach::world) {
        switch (sel.kind) {
        case SelectorKind::any:
            return live_item_count_;
        case SelectorKind::item:
            return sel.target.found() ? global_count_by_item_[sel.target.idx] : 0;
        case SelectorKind::group:
            return sel.target.found() ? global_count_by_group_[sel.target.idx] : 0;
        }
        return 0;
    }
    return count_population_in_space(find_space(origin.space), sel, reach, origin, stop_at);
}

std::uint64_t World::count_population_in_space(
    Slot sp_slot,
    const Selector &sel,
    Reach reach,
    serakki::board::location::Location origin,
    std::uint64_t stop_at
) const noexcept {
    if (reach == Reach::world) return count_population(sel, reach, origin, stop_at);
    if (sp_slot == kNoSlot) return 0;
    const auto &sp = spaces_[sp_slot];

    auto space_total = [&]() -> std::uint64_t {
        switch (sel.kind) {
        case SelectorKind::any:
            return sp.item_count;
        case SelectorKind::item:
            return sel.target.found() ? sp.count_by_item[sel.target.idx] : 0;
        case SelectorKind::group:
            return sel.target.found() ? sp.count_by_group[sel.target.idx] : 0;
        }
        return 0;
    };

    // O(1) board-wide query ("any") and O(1) empty-board early-out!
    const std::uint64_t total = space_total();
    if (reach == Reach::board || total == 0) return total;

    // Fast path for indexed boards (99.999% of runtime).
    if (sp.board_indexed) {
        if (reach == Reach::self) {
            if (origin.position.x >= sp.width || origin.position.y >= sp.height) return 0;
            const DefIdx def =
                sp.cell_defs[static_cast<std::size_t>(origin.position.y) * sp.width + origin.position.x];
            return (def != kNoDef && cfg_.matches(def, sel)) ? 1 : 0;
        }
        if (reach == Reach::away) {
            if (origin.position.x >= sp.width || origin.position.y >= sp.height) return total;
            const DefIdx def =
                sp.cell_defs[static_cast<std::size_t>(origin.position.y) * sp.width + origin.position.x];
            return total - ((def != kNoDef && cfg_.matches(def, sel)) ? 1 : 0);
        }

        // Bitboard Chebyshev neighborhood: close (1), near-close (1..2), near (2).
        const int radius = (reach == Reach::adjacent) ? 1 : 2;
        const int cx = static_cast<int>(origin.position.x);
        const int cy = static_cast<int>(origin.position.y);
        const int y0 = std::max(0, cy - radius);
        const int y1 = std::min(static_cast<int>(sp.height) - 1, cy + radius);
        const int x0 = std::max(0, cx - radius);
        const int x1 = std::min(static_cast<int>(sp.width) - 1, cx + radius);
        if (x0 > x1 || y0 > y1) return 0;

        // Precompute full horizontal bitmask [x0..x1].
        const std::uint64_t full_xmask =
            (x1 - x0 == 63) ? ~std::uint64_t{0} : (((std::uint64_t{1} << (x1 - x0 + 1)) - 1) << x0);
        // For Reach::two, inner rows |dy| <= 1 only accept |dx| == 2.
        std::uint64_t ring2_inner_xmask = 0;
        if (reach == Reach::two) {
            if (cx - 2 >= 0) ring2_inner_xmask |= (std::uint64_t{1} << (cx - 2));
            if (cx + 2 < sp.width) ring2_inner_xmask |= (std::uint64_t{1} << (cx + 2));
        }

        std::uint64_t count = 0;
        for (int y = y0; y <= y1; ++y) {
            const int dy = std::abs(y - cy);
            std::uint64_t xmask = (reach == Reach::two && dy < 2) ? ring2_inner_xmask : full_xmask;
            if (dy == 0 && reach != Reach::two && cx >= 0 && cx < sp.width) {
                xmask &= ~(std::uint64_t{1} << cx);
            }
            std::uint64_t bits = sp.occupied_rows[y] & xmask;
            if (!bits) continue;

            if (sel.kind == SelectorKind::any) {
                count += static_cast<std::uint64_t>(std::popcount(bits));
                if (count >= stop_at) return count;
                continue;
            }

            const DefIdx *row_defs = sp.cell_defs.data() + static_cast<std::size_t>(y) * sp.width;
            if (sel.kind == SelectorKind::item) {
                const DefIdx want = sel.target.idx;
                while (bits) {
                    const int x = std::countr_zero(bits);
                    bits &= bits - 1;
                    if (row_defs[x] == want) {
                        if (++count >= stop_at) return count;
                    }
                }
            } else {
                while (bits) {
                    const int x = std::countr_zero(bits);
                    bits &= bits - 1;
                    if (cfg_.matches(row_defs[x], sel)) {
                        if (++count >= stop_at) return count;
                    }
                }
            }
        }
        return count;
    }

    // Fallback for unindexed provisional boards.
    std::uint64_t count = 0;
    for (Slot s = sp.item_head; s != kNoSlot; s = item_space_next_[s]) {
        if (!cfg_.matches(item_def_[s], sel)) continue;
        const auto &loc = item_loc_[s];
        const std::uint64_t dx = origin.position.x > loc.position.x ? origin.position.x - loc.position.x
                                                                   : loc.position.x - origin.position.x;
        const std::uint64_t dy = origin.position.y > loc.position.y ? origin.position.y - loc.position.y
                                                                   : loc.position.y - origin.position.y;
        const std::uint64_t d = std::max(dx, dy);
        bool ok = false;
        switch (reach) {
        case Reach::self: ok = (d == 0); break;
        case Reach::adjacent: ok = (d == 1); break;
        case Reach::adjacent_or_two: ok = (d == 1 || d == 2); break;
        case Reach::two: ok = (d == 2); break;
        case Reach::away: ok = (d > 0); break;
        case Reach::board:
        case Reach::world: ok = true; break;
        }
        if (ok && ++count >= stop_at) return count;
    }
    return count;
}

} // namespace neon
