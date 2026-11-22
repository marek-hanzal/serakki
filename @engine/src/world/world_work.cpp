#include "world/world.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/timing_wheel.hpp"
#include "kernel/types.hpp"
#include "world/undo_journal.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <vector>

namespace neon {

using serakki::identity::Identity;
using serakki::job::handle::JobHandleVector;
using serakki::slot::Slot;

void World::link_job_list(Slot j, Slot prev, Slot next) {
    jobs_[j].prev = prev;
    jobs_[j].next = next;
    if (prev == kNoSlot)
        job_head_ = j;
    else
        jobs_[prev].next = j;
    if (next == kNoSlot)
        job_tail_ = j;
    else
        jobs_[next].prev = j;
}

void World::unlink_job_list(Slot j) {
    const Slot prev = jobs_[j].prev;
    const Slot next = jobs_[j].next;
    if (prev == kNoSlot)
        job_head_ = next;
    else
        jobs_[prev].next = next;
    if (next == kNoSlot)
        job_tail_ = prev;
    else
        jobs_[next].prev = prev;
    jobs_[j].prev = kNoSlot;
    jobs_[j].next = kNoSlot;
}

void World::link_cond_job_list(Slot j) {
    jobs_[j].cond_prev = cond_job_tail_;
    jobs_[j].cond_next = kNoSlot;
    if (cond_job_tail_ == kNoSlot)
        cond_job_head_ = j;
    else
        jobs_[cond_job_tail_].cond_next = j;
    cond_job_tail_ = j;
}

void World::unlink_cond_job_list(Slot j) {
    const Slot prev = jobs_[j].cond_prev;
    const Slot next = jobs_[j].cond_next;
    if (prev == kNoSlot)
        cond_job_head_ = next;
    else
        jobs_[prev].cond_next = next;
    if (next == kNoSlot)
        cond_job_tail_ = prev;
    else
        jobs_[next].cond_prev = prev;
    jobs_[j].cond_prev = kNoSlot;
    jobs_[j].cond_next = kNoSlot;
}

Slot World::import_job(
    Identity id,
    Identity owner_id,
    Slot owner_slot,
    serakki::uid::Uid recipe_uid,
    DefIdx recipe_idx,
    std::uint64_t duration_ms,
    std::uint64_t remaining_ms
) {
    Slot s = kNoSlot;
    if (!free_job_slots_.empty()) {
        s = free_job_slots_.back();
        free_job_slots_.pop_back();
    } else {
        s = static_cast<Slot>(jobs_.size());
        jobs_.emplace_back();
    }

    const bool conditional = (recipe_idx != kNoDef && cfg_.recipe(recipe_idx).run_while_idx != kNoDef);
    auto &j = jobs_[s];
    j = serakki::job::runtime::JobRuntime{};
    j.id = id;
    j.owner_id = owner_id;
    j.owner_slot = owner_slot;
    j.recipe_uid = recipe_uid;
    j.recipe_idx = recipe_idx;
    j.duration_ms = duration_ms;
    j.remaining_ms = remaining_ms;
    j.ready = (remaining_ms == 0);
    j.deadline_ms = conditional ? 0 : (hdr_.job_timeline_ms + (remaining_ms == 0 ? kStepMs : remaining_ms));
    j.conditional = conditional;
    j.alive = true;

    job_by_id_.insert_or_assign(id, s);
    if (owner_slot != kNoSlot && item_job_slot_[owner_slot] == kNoSlot) item_job_slot_[owner_slot] = s;
    link_job_list(s, job_tail_, kNoSlot);
    if (conditional)
        link_cond_job_list(s);
    else
        job_wheel_.insert(s, j.deadline_ms);
    ++job_count_;
    return s;
}

Slot World::create_job(Slot owner_slot, DefIdx recipe_idx) {
    const auto &r = cfg_.recipe(recipe_idx);
    const Identity id = next_identity();
    const Slot s = import_job(id, item_id_[owner_slot], owner_slot, r.uid, recipe_idx, r.runtime_ms, r.runtime_ms);
    UndoEntry e{};
    e.op = UndoOp::create_job;
    e.slot = s;
    e.p.snap.idx = kNoSnap;
    log_entry(e);
    dirty_ = true;
    return s;
}

void World::erase_job(Slot s) {
    const auto &j = jobs_[s];
    if (!j.alive) return;
    if (tx_depth_ > 0 && !rewinding_) {
        const auto snap_idx = static_cast<std::uint32_t>(undo_job_snaps_.size());
        undo_job_snaps_.push_back({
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
        });
        UndoEntry e{};
        e.op = UndoOp::destroy_job;
        e.slot = s;
        e.p.snap.idx = snap_idx;
        undo_log_.push_back(e);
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
    if (tx_depth_ > 0)
        deferred_free_jobs_.push_back(s);
    else
        free_job_slots_.push_back(s);
    dirty_ = true;
}

bool World::credit_conditional_job(Slot s) {
    auto &j = jobs_[s];
    const std::uint64_t next_rem = j.remaining_ms > kStepMs ? j.remaining_ms - kStepMs : 0;
    const bool next_ready = (next_rem == 0);
    if (next_rem == j.remaining_ms && next_ready == j.ready) return next_ready;
    if (tx_depth_ > 0 && !rewinding_) {
        UndoEntry e{};
        e.op = UndoOp::job_clock;
        e.flags = j.ready ? 1U : 0U;
        e.slot = s;
        e.p.u64.a = j.remaining_ms;
        e.p.u64.b = j.deadline_ms;
        undo_log_.push_back(e);
    }
    j.remaining_ms = next_rem;
    j.ready = next_ready;
    dirty_ = true;
    return next_ready;
}

std::uint64_t World::job_remaining_ms(Slot s) const noexcept {
    const auto &j = jobs_[s];
    if (j.conditional || j.ready) return j.remaining_ms;
    return j.deadline_ms > hdr_.job_timeline_ms ? (j.deadline_ms - hdr_.job_timeline_ms) : 0;
}

void World::collect_due_unconditional_jobs(Identity cutoff, JobHandleVector &ready_jobs) {
    job_wheel_.collect_due(hdr_.job_timeline_ms, scratch_wheel_);
    for (Slot s : scratch_wheel_) {
        auto &j = jobs_[s];
        if (!j.alive || j.conditional || j.id > cutoff) continue;
        if (tx_depth_ > 0 && !rewinding_) {
            UndoEntry e{};
            e.op = UndoOp::job_clock;
            e.flags = j.ready ? 1U : 0U;
            e.slot = s;
            e.p.u64.a = j.remaining_ms;
            e.p.u64.b = j.deadline_ms;
            undo_log_.push_back(e);
        }
        j.remaining_ms = 0;
        j.ready = true;
        j.deadline_ms = hdr_.job_timeline_ms + kStepMs;
        job_wheel_.rekey(s, j.deadline_ms);
        ready_jobs.push_back({j.id, s});
        dirty_ = true;
    }
}

} // namespace neon
