#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_identity/schema/identity_text.hpp"

namespace serakki {
class GameConfig;

[[nodiscard]] IdentityText make_instance_id(Symbol space_uid, const IdentityText &owner_id,
                                            const GameConfig &config,
                                            const std::shared_ptr<RuntimeMemory> &memory);
} // namespace serakki
