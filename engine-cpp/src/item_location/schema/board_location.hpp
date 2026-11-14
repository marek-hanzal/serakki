#pragma once

#include "runtime_identity/schema/identity_text.hpp"

#include <algorithm>
#include <cstdint>
#include <span>

namespace serakki {

struct Position {
    std::uint64_t x{};
    std::uint64_t y{};

    friend bool operator==(const Position &, const Position &) = default;
};

struct BoardLocation {
    IdentityText space;
    Position position;

    friend bool operator==(const BoardLocation &, const BoardLocation &) = default;
};

struct BoardGeometry {
    static constexpr std::uint64_t max_side = 64;

    std::uint64_t width{};
    std::uint64_t height{};
    std::span<const Position> mask;

    [[nodiscard]] bool is_cell(Position position) const noexcept {
        return position.x < width && position.y < height &&
               std::ranges::find(mask, position) == mask.end();
    }
};

} // namespace serakki
