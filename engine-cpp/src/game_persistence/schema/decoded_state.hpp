#pragma once

#include "counter/schema/counter.hpp"
#include "game_time/schema/game_time.hpp"
#include "item_location/schema/board_location.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace serakki {

// Ephemeral ingress values, discarded after admission. Unknown definition names
// remain exact text and coordinates stay wide; they never enter Config's symbols
// or pretend to be compact canonical runtime values before validation succeeds.
struct DecodedCounter {
    std::string uid;
    CounterState state;
};
struct DecodedInventory {
    std::string uid;
    std::string instance;
};
struct DecodedSchedule {
    std::string uid;
    std::uint64_t remaining_ms = 0;
    std::uint64_t pulse_sequence = 0;
};
struct DecodedItem {
    std::string id, item_uid, space;
    IdentityText revision;
    Position position;
    std::optional<std::string> hold_id;
    std::optional<std::vector<DecodedCounter>> counters;
    std::optional<std::vector<DecodedInventory>> inventories;
    std::optional<std::vector<DecodedSchedule>> schedule;
    std::optional<std::uint64_t> interaction_sequence;
};
struct DecodedSpace {
    std::string id, uid;
};
struct DecodedJob {
    std::string id, owner_item_id, production_uid;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
};
struct DecodedAtmosphere {
    std::string space, atmosphere_uid;
    std::optional<std::string> from_atmosphere_uid;
    double duration = 0;
    double elapsed = 0;
};
struct DecodedState {
    GameTime time;
    bool entry_seen = false;
    bool cheats_ever_enabled = false;
    bool speed_up_gameplay = false;
    std::string current_space;
    std::optional<std::string> previous_space, current_playlist_uid;
    std::vector<DecodedSpace> spaces;
    std::vector<DecodedItem> items;
    std::vector<DecodedJob> jobs;
    std::optional<std::vector<DecodedAtmosphere>> atmospheres;
};

} // namespace serakki
