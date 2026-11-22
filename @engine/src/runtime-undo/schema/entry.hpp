#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>

namespace serakki::runtime::undo {

/*
 * A reversible mutation of the command draft. The operation selects the
 * active payload and whether slot identifies an Item, Space or Job. Small
 * changes stay inline. Larger values live in the journal's side buffers.
 */
struct Entry {
    Operation op = Operation::header;
    std::uint8_t flags = 0; /* Bit 0 includes a revision in a move or Counter edit. */
    std::uint16_t aux16 = 0; /* Offset in the Item's Counter or Interval values. */
    serakki::slot::Slot slot = neon::kNoSlot;

    union Payload {
        struct {
            std::uint64_t a;
            std::uint64_t b;
            std::uint64_t c;
        } u64;
        struct {
            serakki::counter::state::CounterState state;
            serakki::identity::Identity rev;
        } counter_rev;
        struct {
            serakki::identity::Identity rev;
            serakki::identity::Identity other_rev;
            serakki::slot::Slot other;
        } item_swap;
        struct {
            serakki::identity::Identity rev;
            std::uint32_t x;
            std::uint32_t y;
        } move_same;
        struct {
            SnapshotIndex idx;
        } snap;
        neon::DefIdx space_definition;

        Payload() noexcept : u64{0, 0, 0} {}
        Payload(serakki::counter::state::CounterState state, serakki::identity::Identity rev) noexcept
            : counter_rev{state, rev} {}
        Payload(
            serakki::slot::Slot other, serakki::identity::Identity rev, serakki::identity::Identity other_rev
        ) noexcept
            : item_swap{rev, other_rev, other} {}
    } p{};

    [[nodiscard]] static std::uint16_t checked_index(std::uint32_t index);

  private:
    [[noreturn, gnu::cold, gnu::noinline]] static void reject_index();
};

static_assert(sizeof(Entry) == 32, "An undo entry must remain exactly 32 bytes.");

}
