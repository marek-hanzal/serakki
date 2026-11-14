#pragma once

#include "game_event/schema/game_event.hpp"

#include <nlohmann/json.hpp>

namespace serakki {
class GameConfig;
class JsonOutput;
void append_game_event(JsonOutput &output, const GameEvent &event, const GameConfig &config);
[[nodiscard]] nlohmann::ordered_json write_game_event(const GameEvent &event,
                                                      const GameConfig &config);
} // namespace serakki
