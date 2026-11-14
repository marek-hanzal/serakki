#pragma once

#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {

// Domain failures throw only after the finite issuer result rejected a draw.
[[nodiscard]] IdentityText issue_identity(RuntimeIdentity &identity);

} // namespace serakki
