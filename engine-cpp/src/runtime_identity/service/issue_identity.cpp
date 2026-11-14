#include "runtime_identity/service/issue_identity.hpp"

#include "game_runtime/error/engine_error.hpp"

namespace serakki {
IdentityText issue_identity(RuntimeIdentity &identity) {
    auto result = identity.issue();
    if (result) {
        return std::move(*result);
    }
    if (result.error() == IdentityIssue::replay_exhausted) {
        // The enclosing replay owner replaces this provisional error with the
        // precise consumed/provided receipt and restores the complete Runtime.
        throw EngineError(ErrorCode::unsupported_operation, "Identity replay is exhausted.");
    }
    throw EngineError(ErrorCode::invalid_runtime, "Runtime identity sequence exhausted.");
}
} // namespace serakki
