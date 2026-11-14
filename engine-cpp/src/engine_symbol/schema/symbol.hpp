#pragma once

#include <cstdint>
#include <limits>

namespace serakki {

// Exact interned text identity. Allocation order has no gameplay ordering meaning.
struct Symbol {
    std::uint32_t index = std::numeric_limits<std::uint32_t>::max();
    [[nodiscard]] bool present() const noexcept {
        return index != std::numeric_limits<std::uint32_t>::max();
    }
    friend bool operator==(Symbol, Symbol) = default;
};

} // namespace serakki
