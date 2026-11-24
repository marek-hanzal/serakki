#include "job/fn/lifecycle.hpp"

#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/fn/edit.hpp"
#include "identity/fn/issue.hpp"
#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/link.hpp"
#include "job/schema/jobs.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "simulation/constant/step_ms.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/job_snapshot.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"

#include <memory>
#include <vector>

namespace serakki::job {

    using serakki::definition::kNoIndex;
    using serakki::identity::Identity;
    using serakki::simulation::kStepMs;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    Slot insert(
        serakki::session::Session &session,
        Identity id,
        Slot owner_slot,
        definition::Index recipe_idx,
        serakki::time::Milliseconds duration_ms,
        serakki::time::Milliseconds remaining_ms
    ) {
        Slot job_slot = kNoSlot;
        if (!session.jobs.free_slots.empty()) {
            job_slot = session.jobs.free_slots.back();
            session.jobs.free_slots.pop_back();
        } else {
            job_slot = static_cast<Slot>(session.jobs.rows.size());
            session.jobs.rows.emplace_back();
        }

        const bool conditional = session.config->recipes.entries[recipe_idx].run_while_idx != kNoIndex;
        auto &run = session.jobs.rows[job_slot];
        run = serakki::job::runtime::JobRuntime{};
        run.id = id;
        run.owner_slot = owner_slot;
        run.recipe_idx = recipe_idx;
        run.duration_ms = duration_ms;
        run.remaining_ms = remaining_ms;
        run.deadline_ms =
            conditional ? 0 : (session.header.job_timeline_ms + (remaining_ms == 0 ? kStepMs : remaining_ms));
        run.conditional = conditional;
        run.alive = true;

        flat_map::insert_or_assign(session.jobs.by_id, id, job_slot);
        if (owner_slot != kNoSlot && session.items.job_slots[owner_slot] == kNoSlot) {
            session.items.job_slots[owner_slot] = job_slot;
        }
        serakki::job::link(session.jobs, job_slot, session.jobs.tail, kNoSlot);
        if (conditional) {
            serakki::job::link_conditional(session.jobs, job_slot);
        } else {
            timing::wheel::insert(session.jobs.wheel, job_slot, run.deadline_ms);
        }
        ++session.jobs.live_count;
        return job_slot;
    }

    Slot create(serakki::session::Session &session, Slot owner_slot, definition::Index recipe_idx) {
        const auto &r = session.config->recipes.entries[recipe_idx];
        const Identity id = serakki::identity::issue(session.identity_cursor);
        const Slot job_slot = serakki::job::insert(session, id, owner_slot, recipe_idx, r.runtime_ms, r.runtime_ms);
        serakki::undo::log(
            session.journal,
            undo::Entry{
                .operation = undo::Operation::create_job,
                .slot = job_slot,
                .payload = {.snapshot_index = undo::kNoSnapshot},
            }
        );
        session.dirty = true;
        return job_slot;
    }

    undo::JobSnapshot snapshot(const serakki::job::Jobs &jobs, Slot job_slot) noexcept {
        const auto &run = jobs.rows[job_slot];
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

    void detach(serakki::session::Session &session, Slot job_slot) {
        auto &run = session.jobs.rows[job_slot];
        flat_map::erase(session.jobs.by_id, run.id);
        if (run.owner_slot != kNoSlot && session.items.job_slots[run.owner_slot] == job_slot) {
            session.items.job_slots[run.owner_slot] = kNoSlot;
        }
        serakki::job::unlink(session.jobs, job_slot);
        if (run.conditional) {
            serakki::job::unlink_conditional(session.jobs, job_slot);
        } else {
            timing::wheel::erase(session.jobs.wheel, job_slot);
        }
        run.alive = false;
        --session.jobs.live_count;
    }

    void erase(serakki::session::Session &session, Slot job_slot) {
        if (!session.jobs.rows[job_slot].alive) {
            return;
        }
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            const auto snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.jobs.size());
            session.journal.jobs.push_back(serakki::job::snapshot(session.jobs, job_slot));
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::destroy_job,
                    .slot = job_slot,
                    .payload = {.snapshot_index = snapshot_index},
                }
            );
        }

        serakki::job::detach(session, job_slot);
        if (session.journal.transaction_depth > 0) {
            session.jobs.deferred_free.push_back(job_slot);
        } else {
            session.jobs.free_slots.push_back(job_slot);
        }
        session.dirty = true;
    }

} // namespace serakki::job
