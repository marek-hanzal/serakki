#include "apply/fn/place.hpp"

#include "apply/fn/space.hpp"

#include <algorithm>
#include <cmath>
#include <tuple>

namespace serakki::inline next {
    namespace {
        // Manhattan distance in doubles, then the row, then the column.
        std::tuple<double, std::uint32_t, std::uint32_t> rank(const Position &cell, const Position &anchor) {
            return {std::abs(double(cell.x) - double(anchor.x)) + std::abs(double(cell.y) - double(anchor.y)), cell.y,
                    cell.x};
        }
    } // namespace

    std::expected<Placement, Failure> resolve_destination(ApplyContext &context, const Destination &destination,
                                                          const std::optional<config::PositionTarget> &target,
                                                          const Location &anchor, config::Placement placement) {
        const auto read = context.world.read();
        Placement result{anchor};
        Uid definition = 0;
        Identity owner = 0, space = 0;
        if (target)
            definition = target->space_uid;
        else
            switch (destination.kind) {
            case Destination::Kind::none:
                return result;
            case Destination::Kind::parent: {
                const auto room = read.space_row(destination.space);
                const auto parent = room == no_row ? no_row : read.item_row(read.space(room).owner);
                if (parent == no_row) {
                    result.refusal = refusal::destination("missing-owner");
                    return result;
                }
                const auto cell = read.item_cell(parent);
                result.anchor = {read.space(read.item_core(parent).space).id, {cell.x, cell.y}};
                return result;
            }
            case Destination::Kind::previous:
                if (destination.space == 0) {
                    result.refusal = refusal::destination("missing-previous");
                    return result;
                }
                space = destination.space;
                break;
            case Destination::Kind::space:
                definition = destination.room;
                break;
            case Destination::Kind::inventory:
                owner = destination.owner;
                if (read.item_row(owner) == no_row) {
                    result.refusal = refusal::destination("missing-owner");
                    return result;
                }
                definition = destination.room;
                break;
            }
        if (definition != 0) {
            const auto initialized = initialize_space(context, definition, owner);
            if (!initialized)
                return std::unexpected{initialized.error()};
            if (initialized->refusal) {
                result.refusal = initialized->refusal;
                return result;
            }
            if (initialized->space == 0) {
                result.refusal = refusal::destination("missing-owner");
                return result;
            }
            space = initialized->space;
            if (initialized->created) {
                result.initialized = space;
                result.initialized_uid = definition;
            }
        }
        const auto live = context.world.read();
        if (placement == config::Placement::random)
            result.anchor = {space, anchor.position};
        else if (target)
            result.anchor = {space, {target->x, target->y}};
        else {
            const auto room = live.space_row(space);
            if (room == no_row) {
                result.refusal = refusal::space(space, 0);
                return result;
            }
            const auto &geometry = live.config().spaces()[live.config().space(live.space(room).active)];
            result.anchor = {space, {geometry.width / 2u, geometry.height / 2u}};
        }
        return result;
    }

    std::optional<Failure> choose_cells(ApplyContext &context, const Location &anchor, std::uint64_t count,
                                        config::Placement placement, std::uint32_t except,
                                        std::vector<Position> &cells) {
        cells.clear();
        const auto read = context.world.read();
        const auto room = read.space_row(anchor.space);
        if (room == no_row)
            return refusal::space(anchor.space, 0);
        const auto &geometry = read.config().spaces()[read.config().space(read.space(room).active)];
        std::vector<Position> board, free;
        for (std::uint32_t y = 0; y < geometry.height; ++y)
            for (std::uint32_t x = 0; x < geometry.width; ++x)
                if (geometry.enabled_cell(x, y)) {
                    board.push_back({x, y});
                    const auto occupant = read.occupant(room, x, y);
                    if (occupant == no_row || occupant == except)
                        free.push_back({x, y});
                }
        if (count > free.size())
            return refusal::full();
        if (placement == config::Placement::drop) {
            std::ranges::sort(free, {}, [&](const Position &cell) { return rank(cell, anchor.position); });
            cells.assign(free.begin(), free.begin() + static_cast<std::ptrdiff_t>(count));
            return std::nullopt;
        }
        for (std::uint64_t index = 0; index < count; ++index) {
            const auto &drawn = board[context.random.pick(board.size())];
            const auto nearest = std::ranges::min_element(free, {}, [&](const Position &cell) { return rank(cell, drawn); });
            cells.push_back(*nearest);
            free.erase(nearest);
        }
        return std::nullopt;
    }
} // namespace serakki::inline next
