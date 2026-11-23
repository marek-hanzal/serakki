#include "runtime/service/runtime.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "job/fn/link.hpp"
#include "job/schema/jobs.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/job_snapshot.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "recipe/schema/recipe.hpp"

#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoDef;
using neon::kNoSlot;
using neon::kStepMs;
using serakki::identity::Identity;
using serakki::slot::Slot;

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

    const bool conditional = config_.recipes.entries[recipe_idx].run_while_idx != kNoDef;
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
    serakki::job::link(jobs_, job_slot, jobs_.tail, kNoSlot);
    if (conditional)
        serakki::job::link_conditional(jobs_, job_slot);
    else
        timing::wheel::insert(jobs_.wheel, job_slot, run.deadline_ms);
    ++jobs_.live_count;
    return job_slot;
}

Slot Runtime::create_job(Slot owner_slot, DefIdx recipe_idx) {
    const auto &r = config_.recipes.entries[recipe_idx];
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
    serakki::job::unlink(jobs_, job_slot);
    if (run.conditional)
        serakki::job::unlink_conditional(jobs_, job_slot);
    else
        timing::wheel::erase(jobs_.wheel, job_slot);
    run.alive = false;
    --jobs_.live_count;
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
