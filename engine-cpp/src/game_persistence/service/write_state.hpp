#pragma once

#include "game_persistence/schema/checkpoint.hpp"

#include <memory>
#include <memory_resource>
#include <nlohmann/json.hpp>
#include <vector>

namespace serakki {

class GameConfig;
class JsonOutput;

// A terminal receipt retains one Item and exactly its receipts, never the world
// pages that happened to contain it. The lease outlives all PMR containers.
struct CapturedItem {
  private:
    std::shared_ptr<RuntimeMemory> memory_;

  public:
    CapturedItem(const RuntimeItem &value, const RuntimeState &state,
                 std::shared_ptr<RuntimeMemory> memory);
    CapturedItem(const CapturedItem &) = delete;
    CapturedItem &operator=(const CapturedItem &) = delete;

    RuntimeItem item;
    std::pmr::vector<CounterReceipt> counters;
    std::pmr::vector<InventoryBinding> inventories;
    std::pmr::vector<ScheduleReceipt> schedules;
};

[[nodiscard]] std::shared_ptr<const CapturedItem>
capture_item(const RuntimeItem &item, const RuntimeState &state,
             std::shared_ptr<RuntimeMemory> memory);
void append_terminal_item(JsonOutput &output, const CapturedItem &captured,
                          const GameConfig &config);
void append_runtime_item(JsonOutput &output, const RuntimeItem &item, const RuntimeState &state,
                         const GameConfig &config);
void append_state(JsonOutput &output, const RuntimeState &state, const GameConfig &config);
void append_checkpoint(JsonOutput &output, const Checkpoint &checkpoint, const GameConfig &config);
void append_runtime_job(JsonOutput &output, const RuntimeJob &job, const GameConfig &config);
void append_cheats_state(JsonOutput &output, const RuntimeState &state);
[[nodiscard]] nlohmann::ordered_json write_runtime_job(const RuntimeJob &job,
                                                       const GameConfig &config);
[[nodiscard]] nlohmann::ordered_json write_cheats_state(const RuntimeState &state);
[[nodiscard]] nlohmann::ordered_json write_terminal_item(const CapturedItem &captured,
                                                         const GameConfig &config);
[[nodiscard]] nlohmann::ordered_json
write_runtime_item(const RuntimeItem &item, const RuntimeState &state, const GameConfig &config);
[[nodiscard]] nlohmann::ordered_json write_state(const RuntimeState &state,
                                                 const GameConfig &config);
[[nodiscard]] nlohmann::ordered_json write_checkpoint(const Checkpoint &checkpoint,
                                                      const GameConfig &config);

} // namespace serakki
