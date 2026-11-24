/* long-file: 316 lines; installation, retirement and undo restore maintain the same Item slots and indexes. */
#include "item/fn/lifecycle.hpp"

#include "board-index/fn/edit.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/schema/initial.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "flat-map/fn/edit.hpp"
#include "identity/fn/issue.hpp"
#include "identity/schema/identity.hpp"
#include "interval/fn/schedule.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "item/fn/link.hpp"
#include "item/fn/link_space.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "location/schema/coordinate.hpp"
#include "location/schema/location.hpp"
#include "population/fn/edit.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "simulation/constant/step_ms.hpp"
#include "simulation/schema/phase.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/item_snapshot.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"
#include "vector/fn/buffer.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"
#include "vector/schema/vector.hpp"

#include <cstdint>
#include <memory>
#include <span>
#include <utility>
#include <vector>

namespace serakki::item {

    using serakki::definition::kNoIndex;
    using serakki::identity::Identity;
    using serakki::simulation::kStepMs;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using BoardLocation = serakki::board::location::Location;

    Slot insert(
        serakki::session::Session &session,
        Identity id,
        Identity rev,
        Identity hold,
        definition::Index def_idx,
        BoardLocation loc,
        Slot space_slot,
        bool has_counters,
        serakki::item::runtime::Counters counters,
        bool has_schedule,
        serakki::item::runtime::Deadlines timer_deadlines
    ) {
        Slot item_slot = kNoSlot;
        if (!session.items.free_slots.empty()) {
            item_slot = session.items.free_slots.back();
            session.items.free_slots.pop_back();
            ++session.items.generations[item_slot];
        } else {
            item_slot = static_cast<Slot>(session.items.ids.size());
            session.items.ids.push_back(0);
            session.items.generations.push_back(1);
            session.items.revisions.push_back(0);
            session.items.definitions.push_back(kNoIndex);
            session.items.locations.push_back({});
            session.items.space_slots.push_back(kNoSlot);
            session.items.holds.push_back(0);
            session.items.job_slots.push_back(kNoSlot);
            session.items.order_keys.push_back(0);
            session.items.previous_in_order.push_back(kNoSlot);
            session.items.next_in_order.push_back(kNoSlot);
            session.items.previous_in_space.push_back(kNoSlot);
            session.items.next_in_space.push_back(kNoSlot);
            session.items.counter_masks.push_back(0);
            session.items.has_counters.push_back(0);
            session.items.counter_entries.emplace_back();
            session.items.schedule_present.push_back(0);
            session.items.timer_dirty.push_back(0);
            session.items.deadlines.emplace_back();
        }

        session.items.ids[item_slot] = id;
        session.items.revisions[item_slot] = rev;
        session.items.definitions[item_slot] = def_idx;
        session.items.locations[item_slot] = loc;
        session.items.space_slots[item_slot] = space_slot;
        session.items.holds[item_slot] = hold;
        session.items.job_slots[item_slot] = kNoSlot;
        session.items.order_keys[item_slot] = session.next_order_key++;

        std::uint64_t mask = 0;
        for (const auto &counter : vector::view(counters)) {
            if (counter.definition_index != kNoIndex && counter.definition_index < 64) {
                mask |= (std::uint64_t{1} << counter.definition_index);
            }
        }
        session.items.counter_masks[item_slot] = mask;
        session.items.has_counters[item_slot] = has_counters ? 1 : 0;
        session.items.counter_entries[item_slot] = std::move(counters);
        session.items.schedule_present[item_slot] = has_schedule ? 1 : 0;
        session.items.timer_dirty[item_slot] = 0;
        session.items.deadlines[item_slot] = std::move(timer_deadlines);

        flat_map::insert_or_assign(session.items.by_id, id, item_slot);
        serakki::item::link(session.items, item_slot, session.items.tail, kNoSlot);
        if (space_slot != kNoSlot) {
            serakki::item::link_space(
                session.items,
                session.spaces,
                item_slot,
                space_slot,
                session.spaces.rows[space_slot].item_tail,
                kNoSlot
            );
            serakki::board::index::insert(session.spaces, session.items, session.config->spaces, item_slot);
        }
        serakki::population::increment(session.population, session.spaces, session.config->items, space_slot, def_idx);
        ++session.items.live_count;
        return item_slot;
    }

    Slot create(
        serakki::session::Session &session,
        definition::Index def_idx,
        Slot space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y
    ) {
        const auto &def = session.config->items.entries[def_idx];
        const Identity id = serakki::identity::issue(session.identity_cursor);
        const Identity rev = serakki::identity::issue(session.identity_cursor);

        serakki::item::runtime::Counters counters;
        const bool has_counters = !def.initial_counters.empty();
        if (has_counters) {
            vector::reserve(counters, static_cast<std::uint32_t>(def.initial_counters.size()));
            for (const auto &initial : def.initial_counters) {
                vector::push_back(counters, {initial.counter.uid, initial.counter.index, initial.state});
            }
        }

        const auto &intervals = def.intervals;
        const bool has_sched = !intervals.authored.empty();
        serakki::item::runtime::Deadlines deadlines;
        if (has_sched) {
            /*
             * Items spawned during Phase 2 (before timer_timeline_ms advances) receive +kStepMs offset
             * so they earn zero retroactive time during this step.
             */
            const std::uint64_t base_timeline = session.header.step_phase == simulation::Phase::jobs
                                                    ? (session.header.timer_timeline_ms + kStepMs)
                                                    : session.header.timer_timeline_ms;
            vector::resize(deadlines, static_cast<std::uint32_t>(intervals.by_uid.size()));
            const auto receipts = vector::view(deadlines);
            for (std::uint32_t receipt_slot = 0; receipt_slot < intervals.by_uid.size(); ++receipt_slot) {
                const auto &interval = intervals.authored[intervals.by_uid[receipt_slot]];
                receipts[receipt_slot] = base_timeline + interval.period_ms;
            }
        }

        const BoardLocation loc{{x, y}, session.spaces.rows[space_slot].id};
        const Slot item_slot = serakki::item::insert(
            session,
            id,
            rev,
            0,
            def_idx,
            loc,
            space_slot,
            has_counters,
            std::move(counters),
            has_sched,
            std::move(deadlines)
        );
        if (has_sched) {
            serakki::interval::activate(session.intervals, session.items, item_slot);
        }

        serakki::undo::log(
            session.journal,
            undo::Entry{
                .operation = undo::Operation::create_item,
                .slot = item_slot,
                .payload = {.snapshot_index = undo::kNoSnapshot},
            }
        );
        session.dirty = true;
        return item_slot;
    }

    undo::ItemSnapshot snapshot(const serakki::item::Items &items, Slot item_slot) {
        return {
            item_slot,
            items.ids[item_slot],
            items.generations[item_slot],
            items.revisions[item_slot],
            items.definitions[item_slot],
            items.locations[item_slot],
            items.space_slots[item_slot],
            items.holds[item_slot],
            items.order_keys[item_slot],
            items.previous_in_order[item_slot],
            items.next_in_order[item_slot],
            items.previous_in_space[item_slot],
            items.next_in_space[item_slot],
            items.has_counters[item_slot] != 0,
            items.counter_entries[item_slot],
            items.schedule_present[item_slot] != 0,
            items.deadlines[item_slot],
        };
    }

    void erase(serakki::session::Session &session, Slot item_slot, bool defer_free) {
        if (session.items.schedule_present[item_slot]) {
            serakki::interval::deactivate(session.intervals, item_slot);
        }
        serakki::board::index::erase(session.spaces, session.items, session.config->spaces, item_slot);
        serakki::population::decrement(
            session.population,
            session.spaces,
            session.config->items,
            session.items.space_slots[item_slot],
            session.items.definitions[item_slot]
        );
        serakki::item::unlink_space(session.items, session.spaces, item_slot);
        serakki::item::unlink(session.items, item_slot);
        flat_map::erase(session.items.by_id, session.items.ids[item_slot]);
        session.items.ids[item_slot] = 0;
        session.items.holds[item_slot] = 0;
        session.items.job_slots[item_slot] = kNoSlot;
        session.items.space_slots[item_slot] = kNoSlot;
        session.items.counter_masks[item_slot] = 0;
        session.items.has_counters[item_slot] = 0;
        vector::clear(session.items.counter_entries[item_slot]);
        session.items.schedule_present[item_slot] = 0;
        vector::clear(session.items.deadlines[item_slot]);
        --session.items.live_count;
        if (session.journal.transaction_depth > 0) {
            if (defer_free) {
                session.items.deferred_free.push_back(item_slot);
            }
        } else {
            session.items.free_slots.push_back(item_slot);
        }
    }

    void restore(serakki::session::Session &session, const undo::ItemSnapshot &snapshot) {
        const Slot item_slot = snapshot.slot;
        session.items.ids[item_slot] = snapshot.id;
        session.items.generations[item_slot] = snapshot.generation;
        session.items.revisions[item_slot] = snapshot.revision;
        session.items.definitions[item_slot] = snapshot.definition_index;
        session.items.locations[item_slot] = snapshot.location;
        session.items.space_slots[item_slot] = snapshot.space_slot;
        session.items.holds[item_slot] = snapshot.hold;
        session.items.job_slots[item_slot] = kNoSlot;
        session.items.order_keys[item_slot] = snapshot.order_key;
        session.items.has_counters[item_slot] = snapshot.has_counters_field ? 1 : 0;
        session.items.counter_entries[item_slot] = snapshot.counters;
        std::uint64_t mask = 0;
        for (const auto &counter : vector::view(snapshot.counters)) {
            if (counter.definition_index != kNoIndex && counter.definition_index < 64) {
                mask |= (std::uint64_t{1} << counter.definition_index);
            }
        }
        session.items.counter_masks[item_slot] = mask;
        session.items.schedule_present[item_slot] = snapshot.has_schedule ? 1 : 0;
        session.items.deadlines[item_slot] = snapshot.timer_deadlines;

        flat_map::insert_or_assign(session.items.by_id, snapshot.id, item_slot);
        serakki::item::link(session.items, item_slot, snapshot.world_prev, snapshot.world_next);
        if (snapshot.space_slot != kNoSlot) {
            serakki::item::link_space(
                session.items,
                session.spaces,
                item_slot,
                snapshot.space_slot,
                snapshot.space_prev,
                snapshot.space_next
            );
            serakki::board::index::insert(session.spaces, session.items, session.config->spaces, item_slot);
        }
        serakki::population::increment(
            session.population,
            session.spaces,
            session.config->items,
            snapshot.space_slot,
            snapshot.definition_index
        );
        ++session.items.live_count;
        if (snapshot.has_schedule) {
            serakki::interval::activate(session.intervals, session.items, item_slot);
        }
    }

} // namespace serakki::item
