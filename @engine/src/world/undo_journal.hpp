#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/failure.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "world/world_types.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <cstddef>
#include <cstdint>
#include <limits>
#include <string>

namespace neon {

inline constexpr std::uint32_t kNoSnap = std::numeric_limits<std::uint32_t>::max();

struct UndoWatermarks {
    std::size_t log = 0;
    std::size_t headers = 0;
    std::size_t atmos = 0;
    std::size_t items = 0;
    std::size_t spaces = 0;
    std::size_t jobs = 0;
    std::size_t moves = 0;
    std::size_t counter_adds = 0;
};

struct RewindSnapMarks {
    std::size_t items = 0;
    std::size_t spaces = 0;
    std::size_t jobs = 0;
};

using ItemCounters = SmallVec<ItemCounterEntry, 2>;
using ItemDeadlines = SmallVec<std::uint64_t, 2>;

// Snapshots stored in side buffers only for rare structural mutations inside a transaction.
struct DestroyedItemSnap {
    serakki::slot::Slot slot = kNoSlot;
    serakki::identity::Identity id = 0;
    std::uint32_t gen = 0;
    serakki::identity::Identity rev = 0;
    DefIdx def_idx = kNoDef;
    serakki::board::location::Location loc{};
    serakki::slot::Slot space_slot = kNoSlot;
    serakki::identity::Identity hold = 0;
    std::uint64_t order_key = 0;
    serakki::slot::Slot world_prev = kNoSlot;
    serakki::slot::Slot world_next = kNoSlot;
    serakki::slot::Slot space_prev = kNoSlot;
    serakki::slot::Slot space_next = kNoSlot;
    bool has_counters_field = false;
    ItemCounters counters;
    bool has_schedule = false;
    bool timer_fault = false;
    ItemDeadlines timer_deadlines;
};

struct DestroyedSpaceSnap {
    serakki::slot::Slot slot = kNoSlot;
    serakki::identity::Identity id = 0;
    serakki::identity::Identity owner_id = 0;
    serakki::uid::Uid creating_def = 0;
    DefIdx active_def = kNoDef;
    bool board_indexed = true;
    serakki::slot::Slot prev_space = kNoSlot;
    serakki::slot::Slot next_space = kNoSlot;
    serakki::slot::Slot owner_prev = kNoSlot;
    serakki::slot::Slot owner_next = kNoSlot;
    SpaceAtmoState atmo{};
    serakki::slot::Slot atmo_prev = kNoSlot;
    serakki::slot::Slot atmo_next = kNoSlot;
};

struct DestroyedJobSnap {
    serakki::slot::Slot slot = kNoSlot;
    serakki::identity::Identity id = 0;
    serakki::slot::Slot owner_slot = kNoSlot;
    DefIdx recipe_idx = kNoDef;
    serakki::uid::Uid recipe_uid = 0;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
    std::uint64_t deadline_ms = 0;
    bool conditional = false;
    bool ready = false;
    serakki::slot::Slot prev = kNoSlot;
    serakki::slot::Slot next = kNoSlot;
};

struct MoveCrossSnap {
    serakki::slot::Slot old_sp = kNoSlot;
    serakki::slot::Slot old_prev = kNoSlot;
    serakki::slot::Slot old_next = kNoSlot;
    std::uint64_t old_x = 0;
    std::uint64_t old_y = 0;
};

struct CounterAddSnap {
    serakki::uid::Uid uid = 0;
    DefIdx idx = kNoDef;
    serakki::counter::state::CounterState state{};
    bool present = false;
    bool old_has_counters = false;
};

enum class UndoOp : std::uint8_t {
    header,
    timer_frontier,
    create_space,
    destroy_space,
    space_active_def,
    space_index_mode,
    space_atmo,
    create_item,
    destroy_item,
    move_same_space, // flags & 1 => fused rev swap
    move_cross_space,
    item_swap,
    item_rev,
    item_hold,
    item_counter_set, // flags & 1 => fused rev swap
    item_counter_add,
    item_timer_set,
    create_job,
    destroy_job,
    job_clock,
};

// Compact 32-byte (half cache-line) algebraic involution undo record.
struct UndoEntry {
    UndoOp op = UndoOp::header;
    std::uint8_t flags = 0;
    std::uint16_t aux16 = 0;
    serakki::slot::Slot slot = kNoSlot;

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
            std::uint32_t idx;
        } snap;

        Payload() noexcept : u64{0, 0, 0} {}
        Payload(serakki::counter::state::CounterState state, serakki::identity::Identity rev) noexcept
            : counter_rev{state, rev} {}
        Payload(
            serakki::slot::Slot other, serakki::identity::Identity rev, serakki::identity::Identity other_rev
        ) noexcept
            : item_swap{rev, other_rev, other} {}
    } p{};

    [[nodiscard]] static std::uint16_t checked_index(std::uint32_t index) {
        if (index > std::numeric_limits<std::uint16_t>::max()) [[unlikely]] {
            reject_index();
        }
        return static_cast<std::uint16_t>(index);
    }

  private:
    [[noreturn, gnu::cold, gnu::noinline]] static void reject_index() {
        throw Failure(
            WireErrorCode::invalid_runtime,
            {{FailureField::reason, "undo-index-out-of-range"}},
            "Counter or Interval index exceeds the undo journal capacity."
        );
    }
};

static_assert(sizeof(UndoEntry) == 32, "UndoEntry must remain exactly 32 bytes.");

} // namespace neon
