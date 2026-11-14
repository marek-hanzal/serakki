#include "game_runtime/service/capture_terminal_item.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"

namespace serakki {
std::shared_ptr<const CapturedItem>
capture_terminal_item(const RuntimeItem &item, const RuntimeState &state, const GameConfig &config,
                      const std::shared_ptr<RuntimeMemory> &memory) {
    if (!config.item(item.item_uid)) {
        throw EngineError(ErrorCode::invalid_runtime, "Removed Item definition is missing.");
    }
    return capture_item(item, state, memory);
}
} // namespace serakki
