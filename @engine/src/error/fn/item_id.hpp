#pragma once

#include "identity/schema/identity.hpp"

#include <optional>

namespace serakki::error {

    struct Failure;

    /*
     * Reads the first numeric item_id reference in a rejection. Drop uses it
     * to report which of its two participants disappeared during execution.
     */
    [[nodiscard]] std::optional<identity::Identity> item_id(const Failure &failure) noexcept;

} // namespace serakki::error
