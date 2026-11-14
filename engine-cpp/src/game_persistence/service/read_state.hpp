#pragma once

#include "game_persistence/schema/checkpoint.hpp"

#include <memory>
#include <nlohmann/json.hpp>

namespace serakki {

class GameConfig;
class RuntimeIdentity;

// Bootstrap is a normalized, TS-admitted checkpoint plus exact live revisions.
// Admission finishes while coordinates and unresolved definition names are wide.
[[nodiscard]] Checkpoint read_checkpoint(const nlohmann::ordered_json &checkpoint,
                                         const nlohmann::ordered_json &revisions,
                                         const GameConfig &config,
                                         const std::shared_ptr<RuntimeMemory> &memory,
                                         std::shared_ptr<SymbolTable> symbols);

// Portable restore admits the original shape and intrinsic numeric receipts before
// allocating fresh revisions; whole-world semantic checks follow those draws.
// Each Item definition is resolved immediately before its revision draw; failed
// restore never rolls the external identity issuer back.
[[nodiscard]] RuntimeState read_state(const nlohmann::ordered_json &saved, const GameConfig &config,
                                      RuntimeIdentity &identity,
                                      const std::shared_ptr<RuntimeMemory> &memory,
                                      std::shared_ptr<SymbolTable> symbols);

} // namespace serakki
