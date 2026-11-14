#include "space/service/instance_id.hpp"

#include "game_config/schema/game_config.hpp"

#include <nlohmann/json.hpp>

namespace serakki {
IdentityText make_instance_id(Symbol space_uid, const IdentityText &owner_id,
                              const GameConfig &config,
                              const std::shared_ptr<RuntimeMemory> &memory) {
    if (!owner_id.present()) {
        if (const auto *definition = config.space(space_uid)) {
            return IdentityText(config.symbols().text(definition->global_instance), memory);
        }
        return IdentityText(
            nlohmann::ordered_json::array({"global", config.symbols().text(space_uid)}).dump(),
            memory);
    }
    return IdentityText(nlohmann::ordered_json::array(
                            {"inventory", owner_id.text(), config.symbols().text(space_uid)})
                            .dump(),
                        memory);
}
} // namespace serakki
