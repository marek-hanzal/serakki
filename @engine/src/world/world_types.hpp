#pragma once

#include "identity/schema/identity.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <array>
#include <cstdint>
#include <vector>

namespace neon {

struct ItemCounterEntry {
    serakki::uid::Uid uid = 0;
    DefIdx idx = kNoDef; // kNoDef if foreign/unknown counter
    serakki::counter::state::CounterState state{};
};

struct SpaceAtmoState {
    bool present = false;
    DefIdx target_idx = kNoDef;
    serakki::uid::Uid from_uid = 0;
    double duration = 0.0;
    double elapsed = 0.0;
};

struct SpaceRow {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity owner_id = 0;
    serakki::uid::Uid creating_def = 0;
    DefIdx active_def = kNoDef;
    bool alive = false;
    bool board_indexed = true;

    // Intrusive world space order list
    serakki::slot::Slot prev_space = kNoSlot;
    serakki::slot::Slot next_space = kNoSlot;

    // Intrusive per-owner inventory space list (preserves world space order)
    serakki::slot::Slot owner_prev = kNoSlot;
    serakki::slot::Slot owner_next = kNoSlot;

    // Intrusive per-space item list (preserves exact World row order)
    serakki::slot::Slot item_head = kNoSlot;
    serakki::slot::Slot item_tail = kNoSlot;
    std::uint32_t item_count = 0;

    // Spatial board structures
    std::uint8_t width = 0;
    std::uint8_t height = 0;
    std::array<std::uint64_t, 64> occupied_rows{};
    std::vector<serakki::slot::Slot> cells;     // width * height, kNoSlot = empty
    std::vector<DefIdx> cell_defs; // width * height, kNoDef = empty (hot L1 mirror for zero-chase queries)
    std::uint32_t empty_count = 0;

    // O(1) spatial population counters
    std::vector<std::uint32_t> count_by_item;
    std::vector<std::uint32_t> count_by_group;

    // Atmosphere override + intrusive lists
    SpaceAtmoState atmo{};
    serakki::slot::Slot atmo_prev = kNoSlot;
    serakki::slot::Slot atmo_next = kNoSlot;
    serakki::slot::Slot trans_prev = kNoSlot;
    serakki::slot::Slot trans_next = kNoSlot;
};

struct JobRow {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity owner_id = 0;
    serakki::slot::Slot owner_slot = kNoSlot;
    serakki::uid::Uid recipe_uid = 0;
    DefIdx recipe_idx = kNoDef;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
    std::uint64_t deadline_ms = 0;
    bool conditional = false;
    bool ready = false;
    bool alive = false;
    bool wheel_dirty = false;

    // Intrusive all-jobs list
    serakki::slot::Slot prev = kNoSlot;
    serakki::slot::Slot next = kNoSlot;
    // Intrusive conditional-jobs list
    serakki::slot::Slot cond_prev = kNoSlot;
    serakki::slot::Slot cond_next = kNoSlot;
};

enum class StepPhase : std::uint8_t { idle, jobs, intervals, atmospheres };

struct AbortedJobInfo {
    serakki::identity::Identity space = 0;
    serakki::identity::Identity job_id = 0;
    serakki::identity::Identity owner_id = 0;
    serakki::uid::Uid owner_uid = 0;
    serakki::uid::Uid recipe_uid = 0;
};

struct RetireReport {
    std::vector<serakki::item::state::ItemState> items;
    std::vector<std::uint64_t> item_orders;
    std::vector<AbortedJobInfo> aborted_jobs;
    serakki::identity::Identity evacuated_from = 0;
    serakki::identity::Identity evacuated_to = 0;
    serakki::uid::Uid evacuated_def = 0;
};

// Complete scalar header of World.
struct WorldHeader {
    Clock time{};
    bool entry_seen = false;
    bool cheats_ever_enabled = false;
    bool speed_up = false;
    serakki::identity::Identity current_space = 0;
    serakki::identity::Identity previous_space = 0;
    serakki::uid::Uid playlist_uid = 0;
    bool has_atmosphere_map = false;
    std::uint64_t job_timeline_ms = 0;
    std::uint64_t timer_timeline_ms = 0;
    StepPhase step_phase = StepPhase::idle;
    serakki::identity::Identity step_cutoff = 0;
    serakki::identity::Identity timer_frontier = 0;
    bool needs_admission = false;
};

} // namespace neon
