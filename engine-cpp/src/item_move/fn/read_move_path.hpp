#pragma once

#include "item_location/schema/board_location.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <memory_resource>
#include <optional>
#include <span>
#include <variant>
#include <vector>

namespace serakki {

struct MoveTarget {
    // An ordinal addresses only the caller's pinned population, never a later snapshot.
    std::uint32_t item_ordinal{};
    Position position;
};

struct MoveStep {
    Position position;
    std::optional<std::uint32_t> contact_item_ordinal;

    friend bool operator==(const MoveStep &, const MoveStep &) = default;
};

struct MoveGoal {
    enum class Kind : std::uint8_t { wander, nearest };

    Kind kind;
    std::span<const MoveTarget> targets;
};

struct BlockedMove {
    std::size_t visited_cells{};
};

struct WanderMove {
    std::array<MoveStep, 8> steps;
    std::uint8_t count{};
    std::size_t visited_cells{};
};

struct TargetMove {
    MoveStep step;
    std::uint32_t target_item_ordinal{};
    std::uint64_t distance{};
    std::size_t visited_cells{};
};

using MovePlan = std::variant<BlockedMove, WanderMove, TargetMove>;

// Scratch owns its allocations until destruction. Its resource must outlive it and must
// not be reset while these containers retain storage; successive searches reuse capacity.
class MovePathScratch {
  public:
    explicit MovePathScratch(std::pmr::memory_resource *resource);
    MovePathScratch(const MovePathScratch &) = delete;
    MovePathScratch &operator=(const MovePathScratch &) = delete;

  private:
    struct Cell {
        std::uint32_t epoch{};
        std::uint32_t endpoint{};
        std::uint8_t flags{};
    };

    struct QueuedCell {
        std::uint16_t index{};
        std::uint16_t first_step{};
    };

    struct Neighbors {
        std::array<std::uint16_t, 8> indices;
        std::uint8_t count{};
    };

    [[nodiscard]] bool begin(const BoardGeometry &geometry, std::span<const Position> claims,
                             std::span<const MoveTarget> targets, Position origin);
    [[nodiscard]] const Cell *find(std::uint16_t index) const noexcept;
    Cell &touch(std::uint16_t index) noexcept;
    [[nodiscard]] bool is_cell(std::uint16_t index) const noexcept;
    [[nodiscard]] bool is_free(std::uint16_t index) const noexcept;
    [[nodiscard]] std::uint16_t index(Position position) const noexcept;
    [[nodiscard]] Position position(std::uint16_t index) const noexcept;
    [[nodiscard]] Neighbors neighbors(std::uint16_t index) const noexcept;

    friend MovePlan read_move_path(const BoardGeometry &, Position, std::span<const Position>,
                                   MoveGoal, MovePathScratch &);

    std::pmr::vector<Cell> dense_cells_;
    std::pmr::vector<QueuedCell> queue_;
    std::uint16_t width_{};
    std::uint16_t height_{};
    std::uint32_t epoch_{};
};

// Diagonals have equal cost and require both orthogonal side cells to be free.
// Row-major target and adjacency order settle ties; targets are never transit cells.
[[nodiscard]] MovePlan read_move_path(const BoardGeometry &geometry, Position origin,
                                      std::span<const Position> claims, MoveGoal goal,
                                      MovePathScratch &scratch);

} // namespace serakki
