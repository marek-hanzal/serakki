#pragma once
#include "game_runtime/service/runtime_state.hpp"
#include <optional>
#include <vector>

namespace serakki {
// Cold ingress preserves wide coordinates until geometry admission succeeds.
struct DecodedItem {
    RuntimeItem value;
    Position position;
    std::optional<std::vector<CounterReceipt>> counters;
    std::optional<std::vector<ScheduleReceipt>> schedule;
};
struct DecodedState {
    GameTime time;
    bool entry_seen = false, cheats_ever_enabled = false, speed_up_gameplay = false;
    RuntimeId current_space = 0, previous_space = 0;
    Symbol current_playlist_uid;
    std::vector<SpaceInstance> spaces;
    std::vector<DecodedItem> items;
    std::vector<RuntimeJob> jobs;
    std::optional<std::vector<RuntimeAtmosphere>> atmospheres;
};
} // namespace serakki
