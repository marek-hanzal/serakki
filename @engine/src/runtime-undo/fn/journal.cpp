/* long-file: 453 lines; one traversal applies the same reversible entries for rollback, rewind and replay. */
#include "runtime/service/runtime.hpp"
#include "board-index/fn/edit.hpp"
#include "config/schema/config.hpp"

#include "board-location/schema/location.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/small_vec.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"
#include "runtime-interval/schema/schedule.hpp"
#include "item/schema/items.hpp"
#include "job/fn/link.hpp"
#include "job/schema/jobs.hpp"
#include "atmosphere/fn/link.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-undo/schema/counter_snapshot.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/item_snapshot.hpp"
#include "runtime-undo/schema/job_snapshot.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "runtime-undo/schema/marks.hpp"
#include "runtime-undo/schema/mode.hpp"
#include "runtime-undo/schema/move_snapshot.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/replay_marks.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "runtime-undo/schema/space_snapshot.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <cstdint>
#include <utility>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoDef;
using neon::kNoSlot;
using serakki::slot::Slot;

undo::Mark Runtime::undo_mark() const noexcept {
    return journal_.entries.size();
}

undo::Marks Runtime::undo_watermarks() const noexcept {
    return {
        journal_.entries.size(),
        journal_.headers.size(),
        journal_.atmospheres.size(),
        journal_.items.size(),
        journal_.spaces.size(),
        journal_.jobs.size(),
        journal_.moves.size(),
        journal_.counter_adds.size(),
    };
}

undo::Mark Runtime::rewind_cursor() const noexcept {
    return journal_.rewind_depth == 0 ? journal_.entries.size() : journal_.cursor;
}

undo::ReplayMarks Runtime::snapshot_marks() const noexcept {
    return {journal_.items.size(), journal_.spaces.size(), journal_.jobs.size()};
}

undo::Marks Runtime::begin_tx() noexcept {
    ++journal_.transaction_depth;
    return undo_watermarks();
}

void Runtime::commit_tx() noexcept {
    if (journal_.transaction_depth == 0) return;
    --journal_.transaction_depth;
    if (journal_.transaction_depth == 0) {
        clear_journal();
    }
}

void Runtime::rollback_tx(undo::Marks marks) {
    if (journal_.entries.size() > marks.log) {
        journal_.applying = true;
        for (undo::Mark i = journal_.entries.size(); i-- > marks.log;) {
            toggle_entry<undo::Mode::rollback>(journal_.entries[i]);
        }
        flush_deferred_wheels();
        journal_.entries.resize(marks.log);
        journal_.headers.resize(marks.headers);
        journal_.atmospheres.resize(marks.atmospheres);
        journal_.items.resize(marks.items);
        journal_.spaces.resize(marks.spaces);
        journal_.jobs.resize(marks.jobs);
        journal_.moves.resize(marks.moves);
        journal_.counter_adds.resize(marks.counter_adds);
        journal_.applying = false;
    }
    if (journal_.transaction_depth > 0) --journal_.transaction_depth;
    if (journal_.transaction_depth == 0) {
        clear_journal();
    }
}

void Runtime::rewind_range(undo::Mark from, undo::Mark to) {
    journal_.applying = true;
    for (undo::Mark i = from; i-- > to;) {
        toggle_entry<undo::Mode::rewind>(journal_.entries[i]);
    }
    flush_deferred_wheels();
    ++journal_.rewind_depth;
    journal_.cursor = to;
    journal_.applying = false;
}

void Runtime::replay_range(undo::Mark from, undo::Mark to, undo::ReplayMarks snap_marks) {
    journal_.applying = true;
    for (undo::Mark i = from; i < to; ++i) {
        toggle_entry<undo::Mode::replay>(journal_.entries[i], &snap_marks);
    }
    flush_deferred_wheels();
    journal_.items.resize(snap_marks.items);
    journal_.spaces.resize(snap_marks.spaces);
    journal_.jobs.resize(snap_marks.jobs);
    journal_.cursor = to;
    --journal_.rewind_depth;
    journal_.applying = false;
}

void Runtime::clear_journal() noexcept {
    journal_.entries.clear();
    journal_.headers.clear();
    journal_.atmospheres.clear();
    journal_.items.clear();
    journal_.spaces.clear();
    journal_.jobs.clear();
    journal_.moves.clear();
    journal_.counter_adds.clear();
    flush_deferred_frees();
}

void Runtime::log_entry(undo::Entry entry) {
    if (journal_.transaction_depth > 0 && !journal_.applying) journal_.entries.push_back(entry);
}

void Runtime::log_header() {
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto idx = static_cast<undo::SnapshotIndex>(journal_.headers.size());
        journal_.headers.push_back(header_);
        undo::Entry entry{};
        entry.op = undo::Operation::header;
        entry.p.snap.idx = idx;
        journal_.entries.push_back(entry);
    }
}

template <undo::Mode Mode>
void Runtime::toggle_entry(undo::Entry &entry, const undo::ReplayMarks *replay_marks) {
    constexpr bool kRollback = (Mode == undo::Mode::rollback);
    constexpr bool kReplay = (Mode == undo::Mode::replay);
    switch (entry.op) {
    case undo::Operation::header: {
        if constexpr (kRollback) {
            header_ = journal_.headers[entry.p.snap.idx];
        } else {
            std::swap(header_, journal_.headers[entry.p.snap.idx]);
        }
        return;
    }
    case undo::Operation::timer_frontier: {
        if constexpr (kRollback) {
            header_.timer_frontier = entry.p.u64.a;
        } else {
            std::swap(header_.timer_frontier, entry.p.u64.a);
        }
        return;
    }
    case undo::Operation::create_space: {
        if constexpr (kRollback) {
            destroy_space_leaf(entry.slot, true);
            return;
        } else {
            if (entry.p.snap.idx == undo::kNoSnapshot) {
                entry.p.snap.idx = static_cast<undo::SnapshotIndex>(journal_.spaces.size());
                journal_.spaces.push_back(snapshot_space_for_undo(entry.slot));
            } else {
                journal_.spaces[entry.p.snap.idx] = snapshot_space_for_undo(entry.slot);
            }
            destroy_space_leaf(entry.slot, false);
            entry.op = undo::Operation::destroy_space;
            return;
        }
    }
    case undo::Operation::destroy_space: {
        const auto snapshot = journal_.spaces[entry.p.snap.idx];
        restore_space_from_snap(snapshot);
        if constexpr (!kRollback) {
            entry.op = undo::Operation::create_space;
            entry.slot = snapshot.slot;
            if constexpr (kReplay) {
                if (replay_marks && entry.p.snap.idx >= replay_marks->spaces) entry.p.snap.idx = undo::kNoSnapshot;
            }
        }
        return;
    }
    case undo::Operation::space_active_def: {
        auto &space = spaces_.rows[entry.slot];
        const DefIdx current_definition = space.active_def;
        space.active_def = entry.p.space_definition;
        if constexpr (!kRollback) entry.p.space_definition = current_definition;
        serakki::board::index::rebuild(spaces_, items_, config_.spaces, entry.slot);
        return;
    }
    case undo::Operation::space_atmosphere: {
        auto &sp = spaces_.rows[entry.slot];
        const serakki::space::runtime::AtmosphereOverride cur = sp.atmosphere;
        const serakki::space::runtime::AtmosphereOverride target = journal_.atmospheres[entry.p.snap.idx];
        if constexpr (!kRollback) journal_.atmospheres[entry.p.snap.idx] = cur;
        if (cur.present && !target.present) serakki::atmosphere::unlink_override(spaces_, entry.slot);
        if (cur.from_uid != 0 && target.from_uid == 0) serakki::atmosphere::unlink_transition(spaces_, entry.slot);
        sp.atmosphere = target;
        if (!cur.present && target.present) serakki::atmosphere::link_override(spaces_, entry.slot);
        if (cur.from_uid == 0 && target.from_uid != 0) serakki::atmosphere::link_transition(spaces_, entry.slot);
        return;
    }
    case undo::Operation::create_item: {
        if constexpr (kRollback) {
            destroy_item_leaf(entry.slot, true);
            return;
        } else {
            if (entry.p.snap.idx == undo::kNoSnapshot) {
                entry.p.snap.idx = static_cast<undo::SnapshotIndex>(journal_.items.size());
                journal_.items.push_back(snapshot_item_for_undo(entry.slot));
            } else {
                journal_.items[entry.p.snap.idx] = snapshot_item_for_undo(entry.slot);
            }
            destroy_item_leaf(entry.slot, false);
            entry.op = undo::Operation::destroy_item;
            return;
        }
    }
    case undo::Operation::destroy_item: {
        const auto &snapshot = journal_.items[entry.p.snap.idx];
        restore_item_from_snap(snapshot);
        if constexpr (!kRollback) {
            entry.op = undo::Operation::create_item;
            entry.slot = snapshot.slot;
            if constexpr (kReplay) {
                if (replay_marks && entry.p.snap.idx >= replay_marks->items) entry.p.snap.idx = undo::kNoSnapshot;
            }
        }
        return;
    }
    case undo::Operation::move_same_space: {
        const Slot s = entry.slot;
        const auto cur_x = static_cast<std::uint32_t>(items_.locations[s].x);
        const auto cur_y = static_cast<std::uint32_t>(items_.locations[s].y);
        serakki::board::index::erase(spaces_, items_, config_.spaces, s);
        items_.locations[s].x = entry.p.move_same.x;
        items_.locations[s].y = entry.p.move_same.y;
        serakki::board::index::insert(spaces_, items_, config_.spaces, s);
        if constexpr (kRollback) {
            if (entry.flags & 1U) items_.revisions[s] = entry.p.move_same.rev;
        } else {
            entry.p.move_same.x = cur_x;
            entry.p.move_same.y = cur_y;
            if (entry.flags & 1U) std::swap(items_.revisions[s], entry.p.move_same.rev);
        }
        return;
    }
    case undo::Operation::move_cross_space: {
        const Slot s = entry.slot;
        auto &snapshot = journal_.moves[entry.p.snap.idx];
        const Slot cur_sp = items_.space_slots[s];
        const serakki::location::Coordinate cur_x = items_.locations[s].x;
        const serakki::location::Coordinate cur_y = items_.locations[s].y;
        const Slot cur_prev = items_.previous_in_space[s];
        const Slot cur_next = items_.next_in_space[s];

        serakki::board::index::erase(spaces_, items_, config_.spaces, s);
        if (cur_sp != snapshot.old_space) {
            dec_pop_counts(cur_sp, items_.definitions[s]);
            detach_item_from_space_lists(s);
            items_.space_slots[s] = snapshot.old_space;
            items_.locations[s].space = spaces_.rows[snapshot.old_space].id;
            attach_item_to_space_lists(s, snapshot.old_space, snapshot.old_prev, snapshot.old_next);
            inc_pop_counts(snapshot.old_space, items_.definitions[s]);
        }
        items_.locations[s].x = snapshot.old_x;
        items_.locations[s].y = snapshot.old_y;
        serakki::board::index::insert(spaces_, items_, config_.spaces, s);

        if constexpr (!kRollback) {
            snapshot.old_space = cur_sp;
            snapshot.old_x = cur_x;
            snapshot.old_y = cur_y;
            snapshot.old_prev = cur_prev;
            snapshot.old_next = cur_next;
        }
        return;
    }
    case undo::Operation::item_swap: {
        auto &swap = entry.p.item_swap;
        serakki::board::index::swap(spaces_, items_, config_.spaces, entry.slot, swap.other);
        if constexpr (kRollback) {
            items_.revisions[entry.slot] = swap.rev;
            items_.revisions[swap.other] = swap.other_rev;
        } else {
            std::swap(items_.revisions[entry.slot], swap.rev);
            std::swap(items_.revisions[swap.other], swap.other_rev);
        }
        return;
    }
    case undo::Operation::item_rev: {
        if constexpr (kRollback) {
            items_.revisions[entry.slot] = entry.p.u64.a;
        } else {
            std::swap(items_.revisions[entry.slot], entry.p.u64.a);
        }
        return;
    }
    case undo::Operation::item_hold: {
        if constexpr (kRollback) {
            items_.holds[entry.slot] = entry.p.u64.a;
        } else {
            std::swap(items_.holds[entry.slot], entry.p.u64.a);
        }
        return;
    }
    case undo::Operation::item_counter_set: {
        if constexpr (kRollback) {
            items_.counter_entries[entry.slot][entry.aux16].state = entry.p.counter_rev.state;
            if (entry.flags & 1U) items_.revisions[entry.slot] = entry.p.counter_rev.rev;
        } else {
            std::swap(items_.counter_entries[entry.slot][entry.aux16].state, entry.p.counter_rev.state);
            if (entry.flags & 1U) std::swap(items_.revisions[entry.slot], entry.p.counter_rev.rev);
        }
        return;
    }
    case undo::Operation::item_counter_add: {
        auto &counters = items_.counter_entries[entry.slot];
        auto &snapshot = journal_.counter_adds[entry.p.snap.idx];
        if (!snapshot.present) {
            const auto counter = counters[entry.aux16];
            counters.erase_at(entry.aux16);
            if (counter.definition_index != kNoDef && counter.definition_index < 64)
                items_.counter_masks[entry.slot] &= ~(std::uint64_t{1} << counter.definition_index);
            const bool cur_has = items_.has_counters[entry.slot] != 0;
            items_.has_counters[entry.slot] = snapshot.old_has_counters ? 1 : 0;
            if constexpr (!kRollback) {
                snapshot.uid = counter.uid;
                snapshot.definition_index = counter.definition_index;
                snapshot.state = counter.state;
                snapshot.old_has_counters = cur_has;
                snapshot.present = true;
            }
        } else {
            counters.insert_at(
                entry.aux16, serakki::counter::runtime::CounterRuntime{snapshot.uid, snapshot.definition_index, snapshot.state}
            );
            if (snapshot.definition_index != kNoDef && snapshot.definition_index < 64)
                items_.counter_masks[entry.slot] |= (std::uint64_t{1} << snapshot.definition_index);
            const bool cur_has = items_.has_counters[entry.slot] != 0;
            items_.has_counters[entry.slot] = snapshot.old_has_counters ? 1 : 0;
            if constexpr (!kRollback) {
                snapshot.old_has_counters = cur_has;
                snapshot.present = false;
            }
        }
        return;
    }
    case undo::Operation::item_timer_set: {
        if constexpr (kRollback) {
            items_.deadlines[entry.slot][entry.aux16] = entry.p.u64.a;
        } else {
            std::swap(items_.deadlines[entry.slot][entry.aux16], entry.p.u64.a);
        }
        if (!items_.timer_dirty[entry.slot]) {
            items_.timer_dirty[entry.slot] = 1;
            intervals_.dirty_slots.push_back(entry.slot);
        }
        return;
    }
    case undo::Operation::create_job: {
        const Slot s = entry.slot;
        if constexpr (!kRollback) {
            const auto snapshot = snapshot_job_for_undo(s);
            if (entry.p.snap.idx == undo::kNoSnapshot) {
                entry.p.snap.idx = static_cast<undo::SnapshotIndex>(journal_.jobs.size());
                journal_.jobs.push_back(snapshot);
            } else {
                journal_.jobs[entry.p.snap.idx] = snapshot;
            }
            entry.op = undo::Operation::destroy_job;
        }
        detach_job(s);
        if constexpr (kRollback) jobs_.deferred_free.push_back(s);
        return;
    }
    case undo::Operation::destroy_job: {
        const auto &snapshot = journal_.jobs[entry.p.snap.idx];
        const Slot s = snapshot.slot;
        auto &j = jobs_.rows[s];
        j.id = snapshot.id;
        j.owner_slot = snapshot.owner_slot;
        j.recipe_idx = snapshot.recipe_idx;
        j.duration_ms = snapshot.duration_ms;
        j.remaining_ms = snapshot.remaining_ms;
        j.deadline_ms = snapshot.deadline_ms;
        j.conditional = snapshot.conditional;
        j.alive = true;
        jobs_.by_id.insert_or_assign(j.id, s);
        if (j.owner_slot != kNoSlot) items_.job_slots[j.owner_slot] = s;
        serakki::job::link(jobs_, s, snapshot.prev, snapshot.next);
        if (j.conditional)
            serakki::job::link_conditional(jobs_, s);
        else
            timing::wheel::insert(jobs_.wheel, s, j.deadline_ms);
        ++jobs_.live_count;
        if constexpr (!kRollback) {
            entry.op = undo::Operation::create_job;
            entry.slot = s;
            if constexpr (kReplay) {
                if (replay_marks && entry.p.snap.idx >= replay_marks->jobs) entry.p.snap.idx = undo::kNoSnapshot;
            }
        }
        return;
    }
    case undo::Operation::job_clock: {
        auto &j = jobs_.rows[entry.slot];
        if constexpr (kRollback) {
            j.remaining_ms = entry.p.u64.a;
            j.deadline_ms = entry.p.u64.b;
        } else {
            std::swap(j.remaining_ms, entry.p.u64.a);
            std::swap(j.deadline_ms, entry.p.u64.b);
        }
        if (!j.conditional && !j.wheel_dirty) {
            j.wheel_dirty = true;
            jobs_.dirty_slots.push_back(entry.slot);
        }
        return;
    }
    }
}

}
