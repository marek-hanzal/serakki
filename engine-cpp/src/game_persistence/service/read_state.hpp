#pragma once
#include "game_persistence/schema/checkpoint.hpp"
#include <nlohmann/json.hpp>
namespace serakki {
class GameConfig;
// Restore preserves IDs, revisions, holds and RNG exactly; it issues no identities.
[[nodiscard]] Checkpoint read_checkpoint(const nlohmann::ordered_json &source,
                                         std::shared_ptr<const GameConfig> config,
                                         const std::shared_ptr<RuntimeMemory> &memory);
[[nodiscard]] RuntimeState read_state(const nlohmann::ordered_json &source,
                                      std::shared_ptr<const GameConfig> config,
                                      const std::shared_ptr<RuntimeMemory> &memory);
} // namespace serakki
