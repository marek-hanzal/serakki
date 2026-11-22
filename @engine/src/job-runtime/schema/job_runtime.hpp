#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::job::runtime {

/**
 * Live record of one paid run of a Production line on a specific Item.
 * World stores it in a reusable Job slot. Simulation uses the work budget
 * and schedule to credit progress, attempt completion and retry blocked
 * outcomes.
 *
 * A conditional Job is credited when Run while passes. An unconditional Job
 * uses a deadline on the shared Job timeline. On checkpoint restore, World
 * resolves the saved owner and recipe and rebuilds the slot links and schedule.
 */
struct JobRuntime {
    /**
     * Identity of the exact paid run. Completion and cancellation use it
     * to find the intended Job when the World reuses slots.
     */
    identity::Identity id = 0;

    /**
     * Identity of the Item doing the work. Receipts and checkpoints carry
     * it so readers can identify the owner independently of reusable slots.
     */
    identity::Identity owner_id = 0;

    /**
     * Slot of the live owner, bound at Job start and checkpoint restore.
     * Simulation uses it to read the Item directly. The journal preserves
     * the link and World retires the Job before releasing the owner's slot.
     */
    serakki::slot::Slot owner_slot = neon::kNoSlot;

    /**
     * Authored Production line UID for work receipts and checkpoints.
     * Restore resolves it against the owning Item's definition.
     */
    serakki::uid::Uid recipe_uid = 0;

    /**
     * Admitted Config index of the owner's Recipe. Simulation uses it to
     * credit and complete work. Projections use it to report Run while.
     * Job creation and checkpoint restore bind it before the Job goes live.
     * The undo journal carries it with the run through rewind and rollback.
     */
    neon::DefIdx recipe_idx = neon::kNoDef;

    /**
     * Total work assigned at start in milliseconds. Progress and the
     * checkpoint retain the original budget for this run.
     */
    std::uint64_t duration_ms = 0;

    /**
     * Work left in milliseconds for a conditional Job, updated on each
     * credited step. Ready Jobs keep zero here. An unconditional Job's
     * live progress until readiness comes from its deadline.
     */
    std::uint64_t remaining_ms = 0;

    /**
     * Due time on the World Job timeline for an unconditional Job. The
     * timing wheel uses it to schedule a completion attempt or a later retry.
     */
    std::uint64_t deadline_ms = 0;

    /**
     * Whether the line has Run while. The World tracks these Jobs in a
     * separate list so Simulation can evaluate their gate before crediting.
     */
    bool conditional = false;

    /**
     * Whether this Job has received all its required work.
     * A blocked outcome can retain the run in this state for another Tick.
     */
    bool ready = false;

    /**
     * Whether the Job slot currently holds a live run. World clears this
     * on retirement and skips retired slots when collecting due work.
     */
    bool alive = false;

    /**
     * Whether a journal pass has queued this Job's deadline for timing-wheel
     * repair. The flag deduplicates the slot until World updates the wheel.
     */
    bool wheel_dirty = false;

    /**
     * Previous and next slot in World Job order. The World preserves this
     * order for traversal, checkpoint emission and rollback.
     */
    serakki::slot::Slot prev = neon::kNoSlot;
    serakki::slot::Slot next = neon::kNoSlot;

    /**
     * Previous and next slot among conditional Jobs. The separate links
     * let Simulation visit the Run while cohort before any completion.
     */
    serakki::slot::Slot cond_prev = neon::kNoSlot;
    serakki::slot::Slot cond_next = neon::kNoSlot;
};

}
