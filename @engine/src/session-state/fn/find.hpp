#pragma once

#include "flat-map/fn/find.hpp"
#include "identity/schema/identity.hpp"
#include "session-state/schema/role.hpp"

#include <cstdint>
#include <optional>

namespace serakki::session::state {

    /*
     * Resolves an identity to a snapshot row of the expected kind. This keeps
     * identity references from resolving to the wrong entity table or token.
     */
    [[nodiscard]] inline std::optional<std::uint32_t> find(
        const Roles &roles,
        identity::Identity id,
        Role::Kind expected
    ) noexcept {
        const auto *role = flat_map::find(roles, id);
        if (!role || role->kind != expected) {
            return {};
        }
        return role->row_index;
    }

} // namespace serakki::session::state
