#include "movement/movement.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "outcome/outcome_types.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "location/schema/location.hpp"
#include "slot/schema/slot.hpp"

#include <algorithm>
#include <bit>
#include <cmath>
#include <tuple>
#include <array>
#include <compare>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <expected>
#include <span>
#include <string>
#include <vector>

namespace neon {

using serakki::grid::Position;
using serakki::slot::Slot;

namespace {

auto exact_rank(Position p, Position anchor) noexcept {
    const double dx = std::abs(static_cast<double>(p.x) - static_cast<double>(anchor.x));
    const double dy = std::abs(static_cast<double>(p.y) - static_cast<double>(anchor.y));
    return std::tuple{dx + dy, p.y, p.x};
}

// Finds nearest free enabled cell to an in-bounds (or near-bounds) anchor using Manhattan rings
// in exact (distance, y, x) order. Marks chosen cell occupied in `avail_rows`.
bool find_nearest_in_rings(
    std::array<std::uint64_t, 64> &avail_rows,
    std::uint8_t width,
    std::uint8_t height,
    int ax,
    int ay,
    std::uint64_t need,
    std::vector<Position> &out
) {
    // Fast d = 0 check
    if (ax >= 0 && ay >= 0 && ax < width && ay < height) {
        const std::uint64_t bit = std::uint64_t{1} << ax;
        if (avail_rows[ay] & bit) {
            avail_rows[ay] &= ~bit;
            out.push_back({static_cast<std::uint64_t>(ax), static_cast<std::uint64_t>(ay)});
            if (out.size() == need) return true;
        }
    }

    const int max_dx = std::max(ax, static_cast<int>(width) - 1 - ax);
    const int max_dy = std::max(ay, static_cast<int>(height) - 1 - ay);
    const int max_d = max_dx + max_dy;

    for (int d = 1; d <= max_d; ++d) {
        const int y0 = std::max(0, ay - d);
        const int y1 = std::min(static_cast<int>(height) - 1, ay + d);
        for (int y = y0; y <= y1; ++y) {
            const std::uint64_t row = avail_rows[y];
            if (!row) continue;
            const int rem = d - std::abs(y - ay);
            if (rem == 0) {
                if (ax >= 0 && ax < width) {
                    const std::uint64_t bit = std::uint64_t{1} << ax;
                    if (row & bit) {
                        avail_rows[y] &= ~bit;
                        out.push_back({static_cast<std::uint64_t>(ax), static_cast<std::uint64_t>(y)});
                        if (out.size() == need) return true;
                    }
                }
            } else {
                // Check smaller x first (`ax - rem`), then larger x (`ax + rem`) for exact (y, x) order!
                const int xl = ax - rem;
                if (xl >= 0 && xl < width) {
                    const std::uint64_t bit = std::uint64_t{1} << xl;
                    if (avail_rows[y] & bit) {
                        avail_rows[y] &= ~bit;
                        out.push_back({static_cast<std::uint64_t>(xl), static_cast<std::uint64_t>(y)});
                        if (out.size() == need) return true;
                    }
                }
                const int xr = ax + rem;
                if (xr >= 0 && xr < width) {
                    const std::uint64_t bit = std::uint64_t{1} << xr;
                    if (avail_rows[y] & bit) {
                        avail_rows[y] &= ~bit;
                        out.push_back({static_cast<std::uint64_t>(xr), static_cast<std::uint64_t>(y)});
                        if (out.size() == need) return true;
                    }
                }
            }
        }
    }
    return out.size() == need;
}

} // namespace

std::expected<std::span<const Position>, OutcomeRefusal> PlacementPlanner::plan_cells(
    const World &world,
    Slot space_slot,
    Position anchor,
    PlacementKind kind,
    std::uint64_t quantity,
    Slot ignored_self_slot,
    serakki::random::RandomService &random,
    bool is_dest_error
) {
    out_.clear();
    if (quantity == 0) return std::span<const Position>{};
    const auto &sp = world.space(space_slot);
    const auto &sdef = cfg_.space(sp.active_def);

    auto full_err = [&]() -> OutcomeRefusal {
        if (is_dest_error) return {DestRefusal{DestFailReason::full}, "full"};
        return {FullRefusal{}, "board:full"};
    };

    // Build available bitboard (enabled & ~occupied).
    std::uint64_t free_total = 0;
    if (sp.board_indexed) {
        const bool ignore_here =
            ignored_self_slot != kNoSlot && world.item_space_slot(ignored_self_slot) == space_slot;
        const auto ig_loc =
            ignore_here ? world.item_loc(ignored_self_slot) : serakki::board::location::Location{};
        // Fast O(1) capacity check before touching rows!
        const std::uint64_t est_free =
            sp.empty_count + (ignore_here && sdef.contains(ig_loc.x, ig_loc.y) ? 1ULL : 0ULL);
        if (quantity > est_free) return std::unexpected(full_err());

        for (std::uint8_t y = 0; y < sdef.height; ++y) {
            std::uint64_t o = sp.occupied_rows[y];
            if (ignore_here && ig_loc.y == y) o &= ~(std::uint64_t{1} << ig_loc.x);
            occ_[y] = sdef.enabled_rows[y] & ~o;
        }
        free_total = est_free;
    } else {
        occ_.fill(0);
        for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
            if (s == ignored_self_slot) continue;
            const auto loc = world.item_loc(s);
            if (loc.x < sdef.width && loc.y < sdef.height)
                occ_[loc.y] |= (std::uint64_t{1} << loc.x);
        }
        for (std::uint8_t y = 0; y < sdef.height; ++y) {
            occ_[y] = sdef.enabled_rows[y] & ~occ_[y];
            free_total += static_cast<std::uint64_t>(std::popcount(occ_[y]));
        }
        if (quantity > free_total) return std::unexpected(full_err());
    }

    out_.reserve(static_cast<std::size_t>(quantity));

    if (kind == PlacementKind::drop) {
        // Fast path: anchor within reasonable integer range (no safe53 float rounding possible).
        if (anchor.x <= 1024 && anchor.y <= 1024) {
            find_nearest_in_rings(
                occ_, sdef.width, sdef.height, static_cast<int>(anchor.x), static_cast<int>(anchor.y), quantity, out_
            );
            return std::span<const Position>{out_};
        }
        // Safe53 edge fallback: collect all free cells and rank with exact double Manhattan.
        std::vector<Position> free_cells;
        free_cells.reserve(static_cast<std::size_t>(free_total));
        for (std::uint8_t y = 0; y < sdef.height; ++y) {
            std::uint64_t bits = occ_[y];
            while (bits) {
                const auto x = static_cast<std::uint64_t>(std::countr_zero(bits));
                bits &= bits - 1;
                free_cells.push_back({x, y});
            }
        }
        auto cmp = [&](Position a, Position b) { return exact_rank(a, anchor) < exact_rank(b, anchor); };
        const auto cnt = static_cast<std::size_t>(quantity);
        if (cnt == 1) {
            out_.push_back(*std::ranges::min_element(free_cells, cmp));
        } else {
            std::partial_sort(free_cells.begin(), free_cells.begin() + static_cast<std::ptrdiff_t>(cnt), free_cells.end(), cmp);
            out_.assign(free_cells.begin(), free_cells.begin() + static_cast<std::ptrdiff_t>(cnt));
        }
        return std::span<const Position>{out_};
    }

    // PlacementKind::random: draw an enabled cell in row-major order, then nearest empty cell to it!
    const auto &enabled = sdef.enabled_cells;
    for (std::uint64_t i = 0; i < quantity; ++i) {
        const auto draw = static_cast<std::size_t>(random.integer(0, enabled.size(), true));
        const Position pt = enabled[draw];
        find_nearest_in_rings(
            occ_, sdef.width, sdef.height, static_cast<int>(pt.x), static_cast<int>(pt.y), i + 1, out_
        );
    }
    return std::span<const Position>{out_};
}

} // namespace neon
