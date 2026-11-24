#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"

#include <cstdint>

namespace serakki::undo {

    /*
     * A reversible mutation of the command draft. The operation selects the
     * active payload and whether slot identifies an Item, Space or Job. Small
     * changes stay inline. Larger values live in the journal's side buffers.
     */
    struct Entry {
        /*
         * Selects the reversible write and which payload member carries its data.
         */
        Operation operation = Operation::header;

        /*
         * A move or Counter edit restores its saved Item revision only when it
         * issued a new one.
         */
        bool restore_revision = false;

        /*
         * Offset within the affected Item's own Counter or Interval values.
         */
        std::uint16_t index = 0;

        /*
         * Storage slot of the Item, Space or Job selected by the operation.
         */
        serakki::slot::Slot slot = slot::kNoSlot;

        /*
         * Inline rollback data. Producers initialize the member selected by
         * operation. The snapshot index addresses that operation's side buffer.
         */
        union {
            SnapshotIndex snapshot_index;
            definition::Index space_definition;
            serakki::identity::Identity item_revision;
            serakki::identity::Identity item_hold;
            serakki::time::Milliseconds interval_deadline_ms;

            /*
             * Identity of the last Item credited in this Interval phase. Pinned
             * reads use the frontier to interpret deadlines for owners still waiting.
             */
            serakki::identity::Identity timer_frontier;

            struct {
                serakki::time::Milliseconds remaining_ms;
                serakki::time::Milliseconds deadline_ms;
            } job_clock;

            struct {
                serakki::counter::state::CounterState state;
                serakki::identity::Identity revision;
            } counter;

            struct {
                serakki::identity::Identity revision;
                serakki::identity::Identity other_revision;
                serakki::slot::Slot other_slot;
            } swap;

            struct {
                serakki::identity::Identity revision;
                std::uint32_t x;
                std::uint32_t y;
            } move;
        } payload{.snapshot_index = kNoSnapshot};
    };

    static_assert(sizeof(Entry) == 32, "An undo entry must remain exactly 32 bytes.");

} // namespace serakki::undo
