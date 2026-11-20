#include "route/fn/route_step.hpp"

#include <vector>

namespace serakki::inline next {
    namespace {
        bool test(const std::array<std::uint64_t, 64> &rows, std::int32_t x, std::int32_t y) {
            return x >= 0 && y >= 0 && x < 64 && y < 64 && (rows[static_cast<std::size_t>(y)] >> x & 1) != 0;
        }

        bool free(const RouteBoard &board, std::int32_t x, std::int32_t y) {
            return test(board.enabled, x, y) && !test(board.occupied, x, y);
        }

        // Enabled neighbours in ascending cell index; a diagonal needs both side cells free.
        template <class Visit> void neighbours(const RouteBoard &board, std::int32_t x, std::int32_t y, Visit visit) {
            for (std::int32_t dy = -1; dy <= 1; ++dy)
                for (std::int32_t dx = -1; dx <= 1; ++dx) {
                    if (dx == 0 && dy == 0)
                        continue;
                    const auto nx = x + dx, ny = y + dy;
                    if (!test(board.enabled, nx, ny))
                        continue;
                    if (dx != 0 && dy != 0 && (!free(board, nx, y) || !free(board, x, ny)))
                        continue;
                    visit(nx, ny);
                }
        }

        std::uint32_t index(std::int32_t x, std::int32_t y) {
            return static_cast<std::uint32_t>(y) * 64 + static_cast<std::uint32_t>(x);
        }
    } // namespace

    std::optional<RouteStep> route_toward(const RouteBoard &board) {
        struct Node {
            std::int32_t x, y, first_x, first_y;
        };
        const auto ox = static_cast<std::int32_t>(board.origin.x), oy = static_cast<std::int32_t>(board.origin.y);
        std::array<std::uint64_t, 64> seen{};
        seen[static_cast<std::size_t>(oy)] |= std::uint64_t{1} << ox;
        std::vector<Node> layer{{ox, oy, ox, oy}}, next;
        for (bool first = true; !layer.empty(); first = false) {
            std::optional<RouteStep> selected;
            std::uint32_t target = ~std::uint32_t{0};
            next.clear();
            for (const auto &node : layer) {
                const bool origin = node.x == ox && node.y == oy;
                neighbours(board, node.x, node.y, [&](std::int32_t nx, std::int32_t ny) {
                    if (test(seen, nx, ny))
                        return;
                    const auto fx = origin ? nx : node.first_x, fy = origin ? ny : node.first_y;
                    const auto cell = index(nx, ny);
                    if (board.endpoint[cell] != RouteBoard::none) {
                        if (!selected || cell < target) {
                            target = cell;
                            selected = RouteStep{{static_cast<std::uint32_t>(fx), static_cast<std::uint32_t>(fy)},
                                                 first ? board.endpoint[cell] : RouteBoard::none};
                        }
                        return;
                    }
                    if (!free(board, nx, ny))
                        return;
                    seen[static_cast<std::size_t>(ny)] |= std::uint64_t{1} << nx;
                    next.push_back({nx, ny, fx, fy});
                });
            }
            if (selected)
                return selected;
            layer.swap(next);
        }
        return std::nullopt;
    }

    std::optional<RouteStep> route_wander(const RouteBoard &board, Random &random) {
        std::vector<RouteStep> choices;
        const auto ox = static_cast<std::int32_t>(board.origin.x), oy = static_cast<std::int32_t>(board.origin.y);
        neighbours(board, ox, oy, [&](std::int32_t nx, std::int32_t ny) {
            const Position cell{static_cast<std::uint32_t>(nx), static_cast<std::uint32_t>(ny)};
            if (const auto contact = board.endpoint[index(nx, ny)]; contact != RouteBoard::none)
                choices.push_back({cell, contact});
            else if (free(board, nx, ny))
                choices.push_back({cell});
        });
        if (choices.empty())
            return std::nullopt;
        return choices[random.pick(choices.size())];
    }
} // namespace serakki::inline next
