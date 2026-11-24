/* long-file: 552 lines; one traversal applies the same reversible entries for rollback, rewind and replay. */
#include "undo/fn/journal.hpp"

#include "atmosphere/fn/link.hpp"
#include "board-index/fn/edit.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/fn/edit.hpp"
#include "interval/schema/schedule.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/fn/link_space.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/lifecycle.hpp"
#include "job/fn/link.hpp"
#include "job/schema/jobs.hpp"
#include "location/schema/coordinate.hpp"
#include "population/fn/edit.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/spaces.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "undo/fn/reconcile.hpp"
#include "undo/schema/counter_snapshot.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/item_snapshot.hpp"
#include "undo/schema/job_snapshot.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/mark.hpp"
#include "undo/schema/marks.hpp"
#include "undo/schema/mode.hpp"
#include "undo/schema/move_snapshot.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/replay_marks.hpp"
#include "undo/schema/snapshot_index.hpp"
#include "undo/schema/space_snapshot.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"

#include <cstdint>
#include <memory>
#include <span>
#include <utility>
#include <vector>

namespace serakki::undo {

    using serakki::definition::kNoIndex;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    namespace {
        void clear(serakki::session::Session &session) noexcept;
        template <Mode M>
        void toggle(serakki::session::Session &session, Entry &entry, const ReplayMarks *replay_marks = nullptr);
    } // namespace

    undo::Mark mark(const serakki::undo::Journal &journal) noexcept {
        return journal.entries.size();
    }

    undo::Marks watermarks(const serakki::undo::Journal &journal) noexcept {
        return {
            journal.entries.size(),
            journal.headers.size(),
            journal.atmospheres.size(),
            journal.items.size(),
            journal.spaces.size(),
            journal.jobs.size(),
            journal.moves.size(),
            journal.counter_adds.size(),
        };
    }

    undo::Mark cursor(const serakki::undo::Journal &journal) noexcept {
        return journal.rewind_depth == 0 ? journal.entries.size() : journal.cursor;
    }

    undo::ReplayMarks snapshots(const serakki::undo::Journal &journal) noexcept {
        return {journal.items.size(), journal.spaces.size(), journal.jobs.size()};
    }

    undo::Marks begin(serakki::undo::Journal &journal) noexcept {
        ++journal.transaction_depth;
        return serakki::undo::watermarks(journal);
    }

    void commit(serakki::session::Session &session) noexcept {
        if (session.journal.transaction_depth == 0) {
            return;
        }
        --session.journal.transaction_depth;
        if (session.journal.transaction_depth == 0) {
            clear(session);
        }
    }

    void rollback(serakki::session::Session &session, undo::Marks marks) {
        if (session.journal.entries.size() > marks.log) {
            session.journal.applying = true;
            for (undo::Mark i = session.journal.entries.size(); i-- > marks.log;) {
                toggle<undo::Mode::rollback>(session, session.journal.entries[i]);
            }
            serakki::undo::flush_wheels(session);
            session.journal.entries.resize(marks.log);
            session.journal.headers.resize(marks.headers);
            session.journal.atmospheres.resize(marks.atmospheres);
            session.journal.items.resize(marks.items);
            session.journal.spaces.resize(marks.spaces);
            session.journal.jobs.resize(marks.jobs);
            session.journal.moves.resize(marks.moves);
            session.journal.counter_adds.resize(marks.counter_adds);
            session.journal.applying = false;
        }
        if (session.journal.transaction_depth > 0) {
            --session.journal.transaction_depth;
        }
        if (session.journal.transaction_depth == 0) {
            clear(session);
        }
    }

    void rewind(serakki::session::Session &session, undo::Mark from, undo::Mark to) {
        session.journal.applying = true;
        for (undo::Mark i = from; i-- > to;) {
            toggle<undo::Mode::rewind>(session, session.journal.entries[i]);
        }
        serakki::undo::flush_wheels(session);
        ++session.journal.rewind_depth;
        session.journal.cursor = to;
        session.journal.applying = false;
    }

    void replay(serakki::session::Session &session, undo::Mark from, undo::Mark to, undo::ReplayMarks snap_marks) {
        session.journal.applying = true;
        for (undo::Mark i = from; i < to; ++i) {
            toggle<undo::Mode::replay>(session, session.journal.entries[i], &snap_marks);
        }
        serakki::undo::flush_wheels(session);
        session.journal.items.resize(snap_marks.items);
        session.journal.spaces.resize(snap_marks.spaces);
        session.journal.jobs.resize(snap_marks.jobs);
        session.journal.cursor = to;
        --session.journal.rewind_depth;
        session.journal.applying = false;
    }

    namespace {

        void clear(serakki::session::Session &session) noexcept {
            session.journal.entries.clear();
            session.journal.headers.clear();
            session.journal.atmospheres.clear();
            session.journal.items.clear();
            session.journal.spaces.clear();
            session.journal.jobs.clear();
            session.journal.moves.clear();
            session.journal.counter_adds.clear();
            serakki::undo::flush_slots(session);
        }

    } // namespace

    void log(serakki::undo::Journal &journal, undo::Entry entry) {
        if (journal.transaction_depth > 0 && !journal.applying) {
            journal.entries.push_back(entry);
        }
    }

    void log(serakki::undo::Journal &journal, const serakki::session::Header &header) {
        if (journal.transaction_depth > 0 && !journal.applying) {
            const auto snapshot_index = static_cast<undo::SnapshotIndex>(journal.headers.size());
            journal.headers.push_back(header);
            journal.entries.push_back(
                {
                    .operation = undo::Operation::header,
                    .payload = {.snapshot_index = snapshot_index},
                }
            );
        }
    }

    namespace {

        template <undo::Mode Mode>
        void toggle(serakki::session::Session &session, undo::Entry &entry, const undo::ReplayMarks *replay_marks) {
            constexpr bool kRollback = (Mode == undo::Mode::rollback);
            constexpr bool kReplay = (Mode == undo::Mode::replay);
            auto &payload = entry.payload;
            switch (entry.operation) {
            case undo::Operation::header: {
                if constexpr (kRollback) {
                    session.header = session.journal.headers[payload.snapshot_index];
                } else {
                    std::swap(session.header, session.journal.headers[payload.snapshot_index]);
                }
                return;
            }
            case undo::Operation::timer_frontier: {
                if constexpr (kRollback) {
                    session.header.timer_frontier = payload.timer_frontier;
                } else {
                    std::swap(session.header.timer_frontier, payload.timer_frontier);
                }
                return;
            }
            case undo::Operation::create_space: {
                if constexpr (kRollback) {
                    serakki::space::erase(session, entry.slot, true);
                    return;
                } else {
                    if (payload.snapshot_index == undo::kNoSnapshot) {
                        payload.snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.spaces.size());
                        session.journal.spaces.push_back(serakki::space::snapshot(session.spaces, entry.slot));
                    } else {
                        session.journal.spaces[payload.snapshot_index] =
                            serakki::space::snapshot(session.spaces, entry.slot);
                    }
                    serakki::space::erase(session, entry.slot, false);
                    entry.operation = undo::Operation::destroy_space;
                    return;
                }
            }
            case undo::Operation::destroy_space: {
                const auto snapshot = session.journal.spaces[payload.snapshot_index];
                serakki::space::restore(session, snapshot);
                if constexpr (!kRollback) {
                    entry.operation = undo::Operation::create_space;
                    entry.slot = snapshot.slot;
                    if constexpr (kReplay) {
                        if (replay_marks && payload.snapshot_index >= replay_marks->spaces) {
                            payload.snapshot_index = undo::kNoSnapshot;
                        }
                    }
                }
                return;
            }
            case undo::Operation::space_active_def: {
                auto &space = session.spaces.rows[entry.slot];
                const definition::Index current_definition = space.active_def;
                space.active_def = payload.space_definition;
                if constexpr (!kRollback) {
                    payload.space_definition = current_definition;
                }
                serakki::board::index::rebuild(session.spaces, session.items, session.config->spaces, entry.slot);
                return;
            }
            case undo::Operation::space_atmosphere: {
                auto &sp = session.spaces.rows[entry.slot];
                const serakki::space::runtime::AtmosphereOverride cur = sp.atmosphere;
                const serakki::space::runtime::AtmosphereOverride target =
                    session.journal.atmospheres[payload.snapshot_index];
                if constexpr (!kRollback) {
                    session.journal.atmospheres[payload.snapshot_index] = cur;
                }
                if (cur.present && !target.present) {
                    serakki::atmosphere::unlink_override(session.spaces, entry.slot);
                }
                if (cur.from_uid != 0 && target.from_uid == 0) {
                    serakki::atmosphere::unlink_transition(session.spaces, entry.slot);
                }
                sp.atmosphere = target;
                if (!cur.present && target.present) {
                    serakki::atmosphere::link_override(session.spaces, entry.slot);
                }
                if (cur.from_uid == 0 && target.from_uid != 0) {
                    serakki::atmosphere::link_transition(session.spaces, entry.slot);
                }
                return;
            }
            case undo::Operation::create_item: {
                if constexpr (kRollback) {
                    serakki::item::erase(session, entry.slot, true);
                    return;
                } else {
                    if (payload.snapshot_index == undo::kNoSnapshot) {
                        payload.snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.items.size());
                        session.journal.items.push_back(serakki::item::snapshot(session.items, entry.slot));
                    } else {
                        session.journal.items[payload.snapshot_index] =
                            serakki::item::snapshot(session.items, entry.slot);
                    }
                    serakki::item::erase(session, entry.slot, false);
                    entry.operation = undo::Operation::destroy_item;
                    return;
                }
            }
            case undo::Operation::destroy_item: {
                const auto &snapshot = session.journal.items[payload.snapshot_index];
                serakki::item::restore(session, snapshot);
                if constexpr (!kRollback) {
                    entry.operation = undo::Operation::create_item;
                    entry.slot = snapshot.slot;
                    if constexpr (kReplay) {
                        if (replay_marks && payload.snapshot_index >= replay_marks->items) {
                            payload.snapshot_index = undo::kNoSnapshot;
                        }
                    }
                }
                return;
            }
            case undo::Operation::move_same_space: {
                const Slot s = entry.slot;
                const auto cur_x = static_cast<std::uint32_t>(session.items.locations[s].x);
                const auto cur_y = static_cast<std::uint32_t>(session.items.locations[s].y);
                serakki::board::index::erase(session.spaces, session.items, session.config->spaces, s);
                session.items.locations[s].x = payload.move.x;
                session.items.locations[s].y = payload.move.y;
                serakki::board::index::insert(session.spaces, session.items, session.config->spaces, s);
                if constexpr (kRollback) {
                    if (entry.restore_revision) {
                        session.items.revisions[s] = payload.move.revision;
                    }
                } else {
                    payload.move.x = cur_x;
                    payload.move.y = cur_y;
                    if (entry.restore_revision) {
                        std::swap(session.items.revisions[s], payload.move.revision);
                    }
                }
                return;
            }
            case undo::Operation::move_cross_space: {
                const Slot s = entry.slot;
                auto &snapshot = session.journal.moves[payload.snapshot_index];
                const Slot cur_sp = session.items.space_slots[s];
                const serakki::location::Coordinate cur_x = session.items.locations[s].x;
                const serakki::location::Coordinate cur_y = session.items.locations[s].y;
                const Slot cur_prev = session.items.previous_in_space[s];
                const Slot cur_next = session.items.next_in_space[s];

                serakki::board::index::erase(session.spaces, session.items, session.config->spaces, s);
                if (cur_sp != snapshot.old_space) {
                    serakki::population::decrement(
                        session.population,
                        session.spaces,
                        session.config->items,
                        cur_sp,
                        session.items.definitions[s]
                    );
                    serakki::item::unlink_space(session.items, session.spaces, s);
                    session.items.space_slots[s] = snapshot.old_space;
                    session.items.locations[s].space = session.spaces.rows[snapshot.old_space].id;
                    serakki::item::link_space(
                        session.items,
                        session.spaces,
                        s,
                        snapshot.old_space,
                        snapshot.old_prev,
                        snapshot.old_next
                    );
                    serakki::population::increment(
                        session.population,
                        session.spaces,
                        session.config->items,
                        snapshot.old_space,
                        session.items.definitions[s]
                    );
                }
                session.items.locations[s].x = snapshot.old_x;
                session.items.locations[s].y = snapshot.old_y;
                serakki::board::index::insert(session.spaces, session.items, session.config->spaces, s);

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
                auto &swap = payload.swap;
                serakki::board::index::swap(
                    session.spaces,
                    session.items,
                    session.config->spaces,
                    entry.slot,
                    swap.other_slot
                );
                if constexpr (kRollback) {
                    session.items.revisions[entry.slot] = swap.revision;
                    session.items.revisions[swap.other_slot] = swap.other_revision;
                } else {
                    std::swap(session.items.revisions[entry.slot], swap.revision);
                    std::swap(session.items.revisions[swap.other_slot], swap.other_revision);
                }
                return;
            }
            case undo::Operation::item_rev: {
                if constexpr (kRollback) {
                    session.items.revisions[entry.slot] = payload.item_revision;
                } else {
                    std::swap(session.items.revisions[entry.slot], payload.item_revision);
                }
                return;
            }
            case undo::Operation::item_hold: {
                if constexpr (kRollback) {
                    session.items.holds[entry.slot] = payload.item_hold;
                } else {
                    std::swap(session.items.holds[entry.slot], payload.item_hold);
                }
                return;
            }
            case undo::Operation::item_counter_set: {
                auto &state = vector::view(session.items.counter_entries[entry.slot])[entry.index].state;
                if constexpr (kRollback) {
                    state = payload.counter.state;
                    if (entry.restore_revision) {
                        session.items.revisions[entry.slot] = payload.counter.revision;
                    }
                } else {
                    std::swap(state, payload.counter.state);
                    if (entry.restore_revision) {
                        std::swap(session.items.revisions[entry.slot], payload.counter.revision);
                    }
                }
                return;
            }
            case undo::Operation::item_counter_add: {
                auto &counters = session.items.counter_entries[entry.slot];
                auto &snapshot = session.journal.counter_adds[payload.snapshot_index];
                if (!snapshot.present) {
                    const auto counter = vector::view(counters)[entry.index];
                    vector::erase(counters, entry.index);
                    if (counter.definition_index != kNoIndex && counter.definition_index < 64) {
                        session.items.counter_masks[entry.slot] &= ~(std::uint64_t{1} << counter.definition_index);
                    }
                    const bool cur_has = session.items.has_counters[entry.slot] != 0;
                    session.items.has_counters[entry.slot] = snapshot.old_has_counters ? 1 : 0;
                    if constexpr (!kRollback) {
                        snapshot.uid = counter.uid;
                        snapshot.definition_index = counter.definition_index;
                        snapshot.state = counter.state;
                        snapshot.old_has_counters = cur_has;
                        snapshot.present = true;
                    }
                } else {
                    vector::insert(
                        counters,
                        entry.index,
                        serakki::counter::runtime::CounterRuntime{snapshot.uid,
                                                                  snapshot.definition_index,
                                                                  snapshot.state}
                    );
                    if (snapshot.definition_index != kNoIndex && snapshot.definition_index < 64) {
                        session.items.counter_masks[entry.slot] |= (std::uint64_t{1} << snapshot.definition_index);
                    }
                    const bool cur_has = session.items.has_counters[entry.slot] != 0;
                    session.items.has_counters[entry.slot] = snapshot.old_has_counters ? 1 : 0;
                    if constexpr (!kRollback) {
                        snapshot.old_has_counters = cur_has;
                        snapshot.present = false;
                    }
                }
                return;
            }
            case undo::Operation::item_timer_set: {
                auto &deadline = vector::view(session.items.deadlines[entry.slot])[entry.index];
                if constexpr (kRollback) {
                    deadline = payload.interval_deadline_ms;
                } else {
                    std::swap(deadline, payload.interval_deadline_ms);
                }
                if (!session.items.timer_dirty[entry.slot]) {
                    session.items.timer_dirty[entry.slot] = 1;
                    session.intervals.dirty_slots.push_back(entry.slot);
                }
                return;
            }
            case undo::Operation::create_job: {
                const Slot s = entry.slot;
                if constexpr (!kRollback) {
                    const auto snapshot = serakki::job::snapshot(session.jobs, s);
                    if (payload.snapshot_index == undo::kNoSnapshot) {
                        payload.snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.jobs.size());
                        session.journal.jobs.push_back(snapshot);
                    } else {
                        session.journal.jobs[payload.snapshot_index] = snapshot;
                    }
                    entry.operation = undo::Operation::destroy_job;
                }
                serakki::job::detach(session, s);
                if constexpr (kRollback) {
                    session.jobs.deferred_free.push_back(s);
                }
                return;
            }
            case undo::Operation::destroy_job: {
                const auto &snapshot = session.journal.jobs[payload.snapshot_index];
                const Slot s = snapshot.slot;
                auto &j = session.jobs.rows[s];
                j.id = snapshot.id;
                j.owner_slot = snapshot.owner_slot;
                j.recipe_idx = snapshot.recipe_idx;
                j.duration_ms = snapshot.duration_ms;
                j.remaining_ms = snapshot.remaining_ms;
                j.deadline_ms = snapshot.deadline_ms;
                j.conditional = snapshot.conditional;
                j.alive = true;
                flat_map::insert_or_assign(session.jobs.by_id, j.id, s);
                if (j.owner_slot != kNoSlot) {
                    session.items.job_slots[j.owner_slot] = s;
                }
                serakki::job::link(session.jobs, s, snapshot.prev, snapshot.next);
                if (j.conditional) {
                    serakki::job::link_conditional(session.jobs, s);
                } else {
                    timing::wheel::insert(session.jobs.wheel, s, j.deadline_ms);
                }
                ++session.jobs.live_count;
                if constexpr (!kRollback) {
                    entry.operation = undo::Operation::create_job;
                    entry.slot = s;
                    if constexpr (kReplay) {
                        if (replay_marks && payload.snapshot_index >= replay_marks->jobs) {
                            payload.snapshot_index = undo::kNoSnapshot;
                        }
                    }
                }
                return;
            }
            case undo::Operation::job_clock: {
                auto &job = session.jobs.rows[entry.slot];
                if constexpr (kRollback) {
                    job.remaining_ms = payload.job_clock.remaining_ms;
                    job.deadline_ms = payload.job_clock.deadline_ms;
                } else {
                    std::swap(job.remaining_ms, payload.job_clock.remaining_ms);
                    std::swap(job.deadline_ms, payload.job_clock.deadline_ms);
                }
                if (!job.conditional && !job.wheel_dirty) {
                    job.wheel_dirty = true;
                    session.jobs.dirty_slots.push_back(entry.slot);
                }
                return;
            }
            }
        }

    } // namespace

} // namespace serakki::undo
