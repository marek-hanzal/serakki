#include "counter/fn/edit.hpp"
#include "identity/fn/issue.hpp"
#include "session/schema/session.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/fn/adjust.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"
#include "undo/schema/counter_snapshot.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"

#include <cstdint>
#include <limits>
#include <optional>
#include <span>
#include <string>
#include <utility>
#include <vector>

namespace serakki::counter {

    using serakki::counter::Value;
    using serakki::counter::state::CounterState;
    using serakki::definition::kNoIndex;
    using serakki::identity::Identity;
    using serakki::slot::Slot;
    using serakki::uid::Uid;

    namespace {

        [[noreturn, gnu::cold, gnu::noinline]] void reject_index() {
            throw error::make(
                serakki::error::WireErrorCode::invalid_runtime,
                {{serakki::error::FailureField::reason, "undo-index-out-of-range"}},
                "Counter or Interval index exceeds the undo journal capacity."
            );
        }

        /*
         * Counter positions can be wider than the offset stored in an undo entry.
         * Check the position before issuing a revision or adding anything to the log.
         */
        [[nodiscard]] std::uint16_t checked_index(std::uint32_t index) {
            if (index > std::numeric_limits<std::uint16_t>::max()) [[unlikely]] {
                reject_index();
            }
            return static_cast<std::uint16_t>(index);
        }

    } // namespace

    std::optional<CounterState> current(
        const serakki::item::Items &items,
        Slot item_slot,
        definition::Index counter_idx
    ) noexcept {
        if (counter_idx == kNoIndex) {
            return {};
        }
        if (counter_idx < 64 && (items.counter_masks[item_slot] & (std::uint64_t{1} << counter_idx)) == 0) {
            return {};
        }
        for (const auto &counter : vector::view(items.counter_entries[item_slot])) {
            if (counter.definition_index == counter_idx) {
                return counter.state;
            }
        }
        return {};
    }

    std::optional<std::pair<CounterState, CounterState>> change(
        serakki::session::Session &session,
        Slot item_slot,
        definition::Index counter_idx,
        Value delta
    ) {
        if (counter_idx == kNoIndex) {
            return {};
        }
        if (counter_idx < 64 && (session.items.counter_masks[item_slot] & (std::uint64_t{1} << counter_idx)) == 0) {
            return {};
        }
        const auto entries = vector::view(session.items.counter_entries[item_slot]);
        const auto count = static_cast<std::uint32_t>(entries.size());
        for (std::uint32_t counter_index = 0; counter_index < count; ++counter_index) {
            if (entries[counter_index].definition_index == counter_idx) {
                const CounterState before = entries[counter_index].state;
                CounterState after = before;
                after.value = serakki::counter::adjust(before.bounds, before.value, delta);
                if (after == before) {
                    return std::pair{before, after};
                }
                const bool record_undo = session.journal.transaction_depth > 0 && !session.journal.applying;
                const auto index = record_undo ? checked_index(counter_index) : std::uint16_t{0};
                const Identity revision = serakki::identity::issue(session.identity_cursor);
                if (record_undo) {
                    session.journal.entries.push_back(
                        {
                            .operation = undo::Operation::item_counter_set,
                            .restore_revision = true,
                            .index = index,
                            .slot = item_slot,
                            .payload = {.counter = {.state = before, .revision = session.items.revisions[item_slot]}},
                        }
                    );
                }
                entries[counter_index].state = after;
                session.items.revisions[item_slot] = revision;
                session.dirty = true;
                return std::pair{before, after};
            }
        }
        return {};
    }

    void set(
        serakki::session::Session &session,
        Slot item_slot,
        Uid uid,
        definition::Index counter_idx,
        CounterState state
    ) {
        auto &counters = session.items.counter_entries[item_slot];
        const auto entries = vector::view(counters);
        std::uint32_t position = 0;
        while (position < entries.size() && entries[position].uid < uid) {
            ++position;
        }
        if (position < entries.size() && entries[position].uid == uid) {
            if (entries[position].state == state) {
                return;
            }
            if (session.journal.transaction_depth > 0 && !session.journal.applying) {
                session.journal.entries.push_back(
                    {
                        .operation = undo::Operation::item_counter_set,
                        .index = checked_index(position),
                        .slot = item_slot,
                        .payload = {.counter = {.state = entries[position].state, .revision = 0}},
                    }
                );
            }
            entries[position].state = state;
            session.dirty = true;
            return;
        }
        const bool old_has = session.items.has_counters[item_slot] != 0;
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            const undo::Entry entry{
                .operation = undo::Operation::item_counter_add,
                .index = checked_index(position),
                .slot = item_slot,
                .payload = {.snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.counter_adds.size())},
            };
            session.journal.counter_adds.push_back({uid, counter_idx, state, false, old_has});
            session.journal.entries.push_back(entry);
        }
        vector::insert(counters, position, serakki::counter::runtime::CounterRuntime{uid, counter_idx, state});
        if (counter_idx != kNoIndex && counter_idx < 64) {
            session.items.counter_masks[item_slot] |= (std::uint64_t{1} << counter_idx);
        }
        session.items.has_counters[item_slot] = 1;
        session.dirty = true;
    }

} // namespace serakki::counter
