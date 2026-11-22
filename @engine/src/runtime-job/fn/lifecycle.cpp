#include "runtime/service/runtime.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/timing_wheel.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/job_snapshot.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"

#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoDef;
using neon::kNoSlot;
using neon::kStepMs;
using serakki::identity::Identity;
using serakki::slot::Slot;

void Runtime::link_job_list(Slot run, Slot prev, Slot next) {
    jobs_.rows[run].prev = prev;
    jobs_.rows[run].next = next;
    if (prev == kNoSlot)
        jobs_.head = run;
    else
        jobs_.rows[prev].next = run;
    if (next == kNoSlot)
        jobs_.tail = run;
    else
        jobs_.rows[next].prev = run;
}

void Runtime::unlink_job_list(Slot run) {
    const Slot prev = jobs_.rows[run].prev;
    const Slot next = jobs_.rows[run].next;
    if (prev == kNoSlot)
        jobs_.head = next;
    else
        jobs_.rows[prev].next = next;
    if (next == kNoSlot)
        jobs_.tail = prev;
    else
        jobs_.rows[next].prev = prev;
    jobs_.rows[run].prev = kNoSlot;
    jobs_.rows[run].next = kNoSlot;
}

void Runtime::link_cond_job_list(Slot run) {
    jobs_.rows[run].cond_prev = jobs_.conditional_tail;
    jobs_.rows[run].cond_next = kNoSlot;
    if (jobs_.conditional_tail == kNoSlot)
        jobs_.conditional_head = run;
    else
        jobs_.rows[jobs_.conditional_tail].cond_next = run;
    jobs_.conditional_tail = run;
}

void Runtime::unlink_cond_job_list(Slot run) {
    const Slot prev = jobs_.rows[run].cond_prev;
    const Slot next = jobs_.rows[run].cond_next;
    if (prev == kNoSlot)
        jobs_.conditional_head = next;
    else
        jobs_.rows[prev].cond_next = next;
    if (next == kNoSlot)
        jobs_.conditional_tail = prev;
    else
        jobs_.rows[next].cond_prev = prev;
    jobs_.rows[run].cond_prev = kNoSlot;
    jobs_.rows[run].cond_next = kNoSlot;
}

Slot Runtime::import_job(
    Identity id,
    Slot owner_slot,
    DefIdx recipe_idx,
    serakki::time::Milliseconds duration_ms,
    serakki::time::Milliseconds remaining_ms
) {
    Slot job_slot = kNoSlot;
    if (!jobs_.free_slots.empty()) {
        job_slot = jobs_.free_slots.back();
        jobs_.free_slots.pop_back();
    } else {
        job_slot = static_cast<Slot>(jobs_.rows.size());
        jobs_.rows.emplace_back();
    }

    const bool conditional = config_.recipe(recipe_idx).run_while_idx != kNoDef;
    auto &run = jobs_.rows[job_slot];
    run = serakki::job::runtime::JobRuntime{};
    run.id = id;
    run.owner_slot = owner_slot;
    run.recipe_idx = recipe_idx;
    run.duration_ms = duration_ms;
    run.remaining_ms = remaining_ms;
    run.deadline_ms = conditional ? 0 : (header_.job_timeline_ms + (remaining_ms == 0 ? kStepMs : remaining_ms));
    run.conditional = conditional;
    run.alive = true;

    jobs_.by_id.insert_or_assign(id, job_slot);
    if (owner_slot != kNoSlot && items_.job_slots[owner_slot] == kNoSlot) items_.job_slots[owner_slot] = job_slot;
    link_job_list(job_slot, jobs_.tail, kNoSlot);
    if (conditional)
        link_cond_job_list(job_slot);
    else
        jobs_.wheel.insert(job_slot, run.deadline_ms);
    ++jobs_.count;
    return job_slot;
}

Slot Runtime::create_job(Slot owner_slot, DefIdx recipe_idx) {
    const auto &r = config_.recipe(recipe_idx);
    const Identity id = next_identity();
    const Slot job_slot = import_job(id, owner_slot, recipe_idx, r.runtime_ms, r.runtime_ms);
    undo::Entry entry{};
    entry.op = undo::Operation::create_job;
    entry.slot = job_slot;
    entry.p.snap.idx = undo::kNoSnapshot;
    log_entry(entry);
    dirty_ = true;
    return job_slot;
}

undo::JobSnapshot Runtime::snapshot_job_for_undo(Slot job_slot) const noexcept {
    const auto &run = jobs_.rows[job_slot];
    return {
        job_slot,
        run.id,
        run.owner_slot,
        run.recipe_idx,
        run.duration_ms,
        run.remaining_ms,
        run.deadline_ms,
        run.conditional,
        run.prev,
        run.next,
    };
}

void Runtime::detach_job(Slot job_slot) {
    auto &run = jobs_.rows[job_slot];
    jobs_.by_id.erase(run.id);
    if (run.owner_slot != kNoSlot && items_.job_slots[run.owner_slot] == job_slot) items_.job_slots[run.owner_slot] = kNoSlot;
    unlink_job_list(job_slot);
    if (run.conditional)
        unlink_cond_job_list(job_slot);
    else
        jobs_.wheel.erase(job_slot);
    run.alive = false;
    --jobs_.count;
}

void Runtime::erase_job(Slot job_slot) {
    if (!jobs_.rows[job_slot].alive) return;
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto snapshot_index = static_cast<undo::SnapshotIndex>(journal_.jobs.size());
        journal_.jobs.push_back(snapshot_job_for_undo(job_slot));
        undo::Entry entry{};
        entry.op = undo::Operation::destroy_job;
        entry.slot = job_slot;
        entry.p.snap.idx = snapshot_index;
        journal_.entries.push_back(entry);
    }

    detach_job(job_slot);
    if (journal_.transaction_depth > 0)
        jobs_.deferred_free.push_back(job_slot);
    else
        jobs_.free_slots.push_back(job_slot);
    dirty_ = true;
}

}
