#include "item_move/fn/read_move_path.hpp"

#include <limits>

namespace serakki {
namespace {

constexpr std::uint8_t disabled = 1;
constexpr std::uint8_t claimed = 2;
constexpr std::uint8_t endpoint = 4;
constexpr std::uint8_t seen = 8;
constexpr std::uint8_t obstacles = disabled | claimed;
static_assert(BoardGeometry::max_side * BoardGeometry::max_side <=
              static_cast<std::uint64_t>(std::numeric_limits<std::uint16_t>::max()) + 1);

} // namespace

MovePathScratch::MovePathScratch(std::pmr::memory_resource *resource)
    : dense_cells_(resource), queue_(resource) {}

bool MovePathScratch::begin(const BoardGeometry &geometry, std::span<const Position> claims,
                            std::span<const MoveTarget> targets, Position origin) {
    if (epoch_ == std::numeric_limits<std::uint32_t>::max()) {
        for (auto &cell : dense_cells_)
            cell.epoch = 0;
        epoch_ = 0;
    }
    ++epoch_;
    // The public guard retains Config's admitted 1..64 geometry. All private cell
    // indices therefore fit in 12 bits without narrowing the external coordinates.
    width_ = static_cast<std::uint16_t>(geometry.width);
    height_ = static_cast<std::uint16_t>(geometry.height);
    dense_cells_.resize(static_cast<std::size_t>(width_) * height_);
    queue_.clear();
    for (Position position : geometry.mask) {
        if (position.x < width_ && position.y < height_)
            touch(index(position)).flags |= disabled;
    }
    for (Position position : claims) {
        if (position.x < width_ && position.y < height_)
            touch(index(position)).flags |= claimed;
    }
    bool has_endpoint = false;
    for (const auto &target : targets) {
        if (target.position.x >= width_ || target.position.y >= height_ ||
            target.position == origin)
            continue;
        const auto target_index = index(target.position);
        if (!is_cell(target_index))
            continue;
        has_endpoint = true;
        auto &cell = touch(target_index);
        cell.flags |= endpoint;
        // Canonical occurrence order keeps the last endpoint supplied for a shared cell.
        cell.endpoint = target.item_ordinal;
    }
    return has_endpoint;
}

const MovePathScratch::Cell *MovePathScratch::find(std::uint16_t index) const noexcept {
    const auto &cell = dense_cells_[index];
    return cell.epoch == epoch_ ? &cell : nullptr;
}

MovePathScratch::Cell &MovePathScratch::touch(std::uint16_t index) noexcept {
    auto &cell = dense_cells_[index];
    if (cell.epoch != epoch_)
        cell = Cell{.epoch = epoch_};
    return cell;
}

bool MovePathScratch::is_cell(std::uint16_t index) const noexcept {
    const auto *cell = find(index);
    return cell == nullptr || (cell->flags & disabled) == 0;
}

bool MovePathScratch::is_free(std::uint16_t index) const noexcept {
    const auto *cell = find(index);
    return cell == nullptr || (cell->flags & obstacles) == 0;
}

std::uint16_t MovePathScratch::index(Position position) const noexcept {
    return static_cast<std::uint16_t>(position.y * width_ + position.x);
}

Position MovePathScratch::position(std::uint16_t index) const noexcept {
    return Position{static_cast<std::uint64_t>(index % width_),
                    static_cast<std::uint64_t>(index / width_)};
}

MovePathScratch::Neighbors MovePathScratch::neighbors(std::uint16_t index) const noexcept {
    Neighbors result{};
    const int x = index % width_;
    const int y = index / width_;
    for (int dy = -1; dy <= 1; ++dy) {
        for (int dx = -1; dx <= 1; ++dx) {
            if (dx == 0 && dy == 0)
                continue;
            const int next_x = x + dx;
            const int next_y = y + dy;
            if (next_x < 0 || next_y < 0 || next_x >= width_ || next_y >= height_)
                continue;
            const auto next = static_cast<std::uint16_t>(next_y * width_ + next_x);
            if (!is_cell(next))
                continue;
            if (dx != 0 && dy != 0 &&
                (!is_free(static_cast<std::uint16_t>(y * width_ + next_x)) ||
                 !is_free(static_cast<std::uint16_t>(next_y * width_ + x))))
                continue;
            result.indices[result.count++] = next;
        }
    }
    return result;
}

MovePlan read_move_path(const BoardGeometry &geometry, Position origin,
                        std::span<const Position> claims, MoveGoal goal, MovePathScratch &scratch) {
    // Full authored admission belongs to Config. Defensive invalid input cannot size
    // an overflowing grid or reach unchecked private indices through this native API.
    if (geometry.width == 0 || geometry.width > BoardGeometry::max_side || geometry.height == 0 ||
        geometry.height > BoardGeometry::max_side || origin.x >= geometry.width ||
        origin.y >= geometry.height)
        return BlockedMove{};
    const bool has_endpoint = scratch.begin(geometry, claims, goal.targets, origin);
    const auto start = scratch.index(origin);
    if (!scratch.is_cell(start))
        return BlockedMove{};
    if (goal.kind == MoveGoal::Kind::wander) {
        WanderMove result{.steps = {}, .visited_cells = 1};
        const auto neighbors = scratch.neighbors(start);
        for (std::uint8_t i = 0; i < neighbors.count; ++i) {
            const auto index = neighbors.indices[i];
            const auto *cell = scratch.find(index);
            const bool contact = cell != nullptr && (cell->flags & endpoint) != 0;
            if (cell != nullptr && (cell->flags & claimed) != 0 && !contact)
                continue;
            result.steps[result.count++] = MoveStep{
                scratch.position(index), contact ? std::optional{cell->endpoint} : std::nullopt};
        }
        return result;
    }
    if (!has_endpoint)
        return BlockedMove{};
    scratch.queue_.push_back({start, start});
    scratch.touch(start).flags |= seen;
    std::size_t cursor = 0;
    std::size_t visited_cells = 0;
    std::uint64_t distance = 0;
    while (cursor < scratch.queue_.size()) {
        const auto end = scratch.queue_.size();
        std::optional<TargetMove> selected;
        std::uint16_t selected_index{};
        while (cursor < end) {
            // Pushing another frontier may grow the queue; no reference into it survives.
            const auto current = scratch.queue_[cursor++];
            ++visited_cells;
            const auto neighbors = scratch.neighbors(current.index);
            for (std::uint8_t i = 0; i < neighbors.count; ++i) {
                const auto next = neighbors.indices[i];
                const auto *cell = scratch.find(next);
                if (cell != nullptr && (cell->flags & seen) != 0)
                    continue;
                const auto first = current.index == start ? next : current.first_step;
                if (cell != nullptr && (cell->flags & endpoint) != 0) {
                    if (!selected || next < selected_index) {
                        selected_index = next;
                        selected = TargetMove{
                            .step = {scratch.position(first),
                                     distance == 0 ? std::optional{cell->endpoint} : std::nullopt},
                            .target_item_ordinal = cell->endpoint,
                        };
                    }
                    continue;
                }
                if (cell != nullptr && (cell->flags & claimed) != 0)
                    continue;
                scratch.touch(next).flags |= seen;
                scratch.queue_.push_back({next, first});
            }
        }
        ++distance;
        if (selected) {
            selected->distance = distance;
            selected->visited_cells = visited_cells;
            return *selected;
        }
    }
    return BlockedMove{visited_cells};
}

} // namespace serakki
