#pragma once

#include <compare>
#include <cstdint>

namespace serakki {

// Exact project-owned AuthorUID. Zero is absent; every other u32 is valid
// independently of definition population or storage order.
struct Symbol {
    std::uint32_t value = 0;
    [[nodiscard]] bool present() const noexcept { return value != 0; }
    friend bool operator==(Symbol, Symbol) = default;
    friend auto operator<=>(Symbol, Symbol) = default;
};

} // namespace serakki
