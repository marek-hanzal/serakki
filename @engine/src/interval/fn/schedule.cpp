#include "interval/fn/schedule.hpp"

#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "interval/schema/receipt_index.hpp"
#include "interval/schema/schedule.hpp"
#include "item-handle/fn/capture.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "simulation/constant/step_ms.hpp"
#include "simulation/schema/phase.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/fn/collect.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "vector/fn/view.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <memory>
#include <span>
#include <string>
#include <vector>

namespace serakki::interval {

    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::item::handle::ItemHandle;
    using serakki::simulation::kStepMs;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    serakki::time::Milliseconds remaining(
        const serakki::item::Items &items,
        const serakki::session::Header &header,
        Slot item_slot,
        interval::ReceiptIndex receipt_slot
    ) noexcept {
        const std::uint64_t deadline = vector::view(items.deadlines[item_slot])[receipt_slot];
        std::uint64_t reference_time = header.timer_timeline_ms;
        if (header.step_phase == simulation::Phase::jobs && items.ids[item_slot] > header.step_cutoff) {
            reference_time = header.timer_timeline_ms + kStepMs;
        } else if (header.step_phase == simulation::Phase::intervals && items.ids[item_slot] <= header.step_cutoff &&
                   items.ids[item_slot] > header.timer_frontier) {
            reference_time = header.timer_timeline_ms - kStepMs;
        }
        return deadline > reference_time ? (deadline - reference_time) : 0;
    }

    void activate(serakki::interval::Schedule &schedule, const serakki::item::Items &items, Slot item_slot) {
        if (!items.schedule_present[item_slot]) {
            return;
        }
        const auto deadlines = vector::view(items.deadlines[item_slot]);
        if (deadlines.empty()) {
            return;
        }
        serakki::time::Milliseconds earliest = deadlines[0];
        for (std::size_t i = 1; i < deadlines.size(); ++i) {
            if (deadlines[i] < earliest) {
                earliest = deadlines[i];
            }
        }
        timing::wheel::insert(schedule.wheel, item_slot, earliest);
    }

    void deactivate(serakki::interval::Schedule &schedule, Slot item_slot) {
        timing::wheel::erase(schedule.wheel, item_slot);
    }

    void collect(serakki::session::Session &session, Identity cutoff, std::vector<ItemHandle> &owners) {
        owners.clear();
        timing::wheel::collect(session.intervals.wheel, session.header.timer_timeline_ms, session.scratch_wheel);
        for (Slot slot : session.scratch_wheel) {
            const Identity id = session.items.ids[slot];
            if (id != 0 && id <= cutoff) {
                owners.push_back(serakki::item::handle::capture(session.items, slot));
            }
        }
        std::ranges::sort(owners, {}, [&session](ItemHandle handle) {
            return session.items.ids[handle.slot];
        });
    }

    void credit(serakki::session::Session &session, Slot item_slot, std::vector<definition::Index> &due_definitions) {
        due_definitions.clear();
        const auto &intervals = session.config->items.entries[session.items.definitions[item_slot]].intervals.authored;
        const std::uint64_t timeline = session.header.timer_timeline_ms;
        const std::uint64_t previous_timeline = timeline - kStepMs;
        const auto deadlines = vector::view(session.items.deadlines[item_slot]);
        const bool record_undo = session.journal.transaction_depth > 0 && !session.journal.applying;
        serakki::time::Milliseconds earliest = std::numeric_limits<std::uint64_t>::max();
        for (std::uint32_t index = 0; index < intervals.size(); ++index) {
            const auto &interval = intervals[index];
            auto &deadline = deadlines[interval.receipt_slot];
            const std::uint64_t previous_remaining = deadline > previous_timeline ? deadline - previous_timeline : 0;
            if (previous_remaining == 0 || previous_remaining > interval.period_ms) {
                throw error::make(WireErrorCode::invalid_runtime, "Interval phase is invalid.");
            }
            if (deadline <= timeline) {
                due_definitions.push_back(index);
                if (record_undo) {
                    session.journal.entries.push_back(
                        {
                            .operation = undo::Operation::item_timer_set,
                            .index = interval.receipt_slot,
                            .slot = item_slot,
                            .payload = {.interval_deadline_ms = deadline},
                        }
                    );
                }
                deadline += interval.period_ms;
            }
            earliest = std::min(earliest, deadline);
        }
        if (record_undo) {
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::timer_frontier,
                    .payload = {.timer_frontier = session.header.timer_frontier},
                }
            );
        }
        session.header.timer_frontier = session.items.ids[item_slot];
        timing::wheel::rekey(session.intervals.wheel, item_slot, earliest);
        session.dirty = true;
    }

    void arm(serakki::interval::Schedule &schedule, const serakki::item::Items &items) {
        /* Activate timers for all imported scheduled items. */
        for (Slot item_slot = items.head; item_slot != kNoSlot; item_slot = items.next_in_order[item_slot]) {
            if (items.schedule_present[item_slot]) {
                serakki::interval::activate(schedule, items, item_slot);
            }
        }
    }

} // namespace serakki::interval
