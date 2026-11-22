// long-file: 288 lines; picks the next Board step from occupancy, interaction rules, and deterministic routing.
#include "movement/movement.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "slot/schema/slot.hpp"

#include <array>
#include <cstdint>
#include <cstddef>
#include <optional>
#include <string>
#include <vector>

namespace neon {

using serakki::slot::Slot;

namespace {

inline std::uint16_t pack_cell(std::uint64_t x, std::uint64_t y) noexcept {
    return static_cast<std::uint16_t>((y << 6U) | x);
}

inline serakki::grid::Position unpack_cell(std::uint16_t c) noexcept {
    return {static_cast<std::uint64_t>(c & 63U), static_cast<std::uint64_t>(c >> 6U)};
}

} // namespace

std::optional<SelectedContact> MovementService::select_contact(DefIdx dragged, DefIdx target) const {
    const InteractionHit hit = cfg_.lookup_interaction(dragged, target);
    if (hit.kind == InteractionHit::kNone) return {};
    if (hit.kind == InteractionHit::kApply) {
        const auto &rule = (*cfg_.item(dragged).interactions)[hit.rule_index];
        return SelectedContact{&rule, *rule.header};
    }
    if (hit.kind == InteractionHit::kReceive) {
        const auto &rule = (*cfg_.item(target).interactions)[hit.rule_index];
        return SelectedContact{&rule, *rule.header};
    }
    // Slow fallback for deferred faults on interaction headers.
    const auto &src = cfg_.item(dragged);
    if (!src.interactions) throw Failure(WireErrorCode::invalid_runtime, src.interactions.error().message);
    for (const auto &rule : *src.interactions) {
        if (!rule.header) throw Failure(WireErrorCode::invalid_runtime, rule.header.error().message);
        if (rule.header->on == ContactOn::apply && cfg_.matches(target, rule.header->selector))
            return SelectedContact{&rule, *rule.header};
    }
    const auto &dst = cfg_.item(target);
    if (!dst.interactions) throw Failure(WireErrorCode::invalid_runtime, dst.interactions.error().message);
    for (const auto &rule : *dst.interactions) {
        if (!rule.header) throw Failure(WireErrorCode::invalid_runtime, rule.header.error().message);
        if (rule.header->on == ContactOn::receive && cfg_.matches(dragged, rule.header->selector))
            return SelectedContact{&rule, *rule.header};
    }
    return {};
}

std::optional<MovementService::Step> MovementService::route_step(
    const World &world,
    Slot source_slot,
    const std::optional<Selector> &target_sel,
    serakki::random::RandomService &random
) {
    const Slot sp_slot = world.item_space_slot(source_slot);
    if (sp_slot == kNoSlot) return {};
    const auto &sp = world.space(sp_slot);
    const auto &sdef = cfg_.space(sp.active_def);
    const serakki::board::location::Location origin = world.item_loc(source_slot);
    if (!sdef.contains(origin.x, origin.y)) return {};

    const DefIdx src_def = world.item_def(source_slot);
    const int ox = static_cast<int>(origin.x);
    const int oy = static_cast<int>(origin.y);
    const int w = static_cast<int>(sdef.width);
    const int h = static_cast<int>(sdef.height);

    // 1. O(1) early-out when targeted selector has zero other instances in this space.
    if (target_sel) {
        std::uint32_t total = 0;
        switch (target_sel->kind) {
        case SelectorKind::any:
            total = sp.item_count;
            break;
        case SelectorKind::item:
            total = target_sel->target.found() ? sp.count_by_item[target_sel->target.idx] : 0;
            break;
        case SelectorKind::group:
            total = target_sel->target.found() ? sp.count_by_group[target_sel->target.idx] : 0;
            break;
        }
        const std::uint32_t self_sub = cfg_.matches(src_def, *target_sel) ? 1U : 0U;
        if (total <= self_sub) return {};
    }

    // Helper for orthogonal walkability around (ox, oy) without copying the whole board yet.
    auto cell_free_at = [&](int x, int y) noexcept -> bool {
        if (x < 0 || x >= w || y < 0 || y >= h) return false;
        const std::uint64_t bit = std::uint64_t{1} << x;
        if ((sdef.enabled_rows[y] & bit) == 0) return false;
        std::uint64_t o = sp.occupied_rows[y];
        if (y == oy) o &= ~(std::uint64_t{1} << ox);
        return (o & bit) == 0;
    };

    const bool lf0 = cell_free_at(ox - 1, oy);
    const bool rf0 = cell_free_at(ox + 1, oy);
    const bool uf0 = cell_free_at(ox, oy - 1);
    const bool df0 = cell_free_at(ox, oy + 1);

    // 2. Wander fast path: zero full-board work, inspect only 8 adjacent cells!
    if (!target_sel) {
        std::array<Step, 8> choices{};
        std::size_t count = 0;
        auto try_wander = [&](int nx, int ny, bool diag_ok) {
            if (!diag_ok || nx < 0 || nx >= w || ny < 0 || ny >= h) return;
            const std::uint64_t bit = std::uint64_t{1} << nx;
            if ((sdef.enabled_rows[ny] & bit) == 0) return;
            if ((sp.occupied_rows[ny] & bit) == 0) {
                choices[count++] = {{static_cast<std::uint64_t>(nx), static_cast<std::uint64_t>(ny)}, kNoSlot};
                return;
            }
            const std::size_t idx = static_cast<std::size_t>(ny) * w + nx;
            const Slot occ = sp.cells[idx];
            if (occ != kNoSlot && world.item_hold(occ) == 0 &&
                select_contact(src_def, sp.cell_defs[idx]).has_value()) {
                choices[count++] = {{static_cast<std::uint64_t>(nx), static_cast<std::uint64_t>(ny)}, occ};
            }
        };
        // Exact (dy = -1..1, dx = -1..1) order.
        try_wander(ox - 1, oy - 1, lf0 && uf0);
        try_wander(ox, oy - 1, true);
        try_wander(ox + 1, oy - 1, rf0 && uf0);
        try_wander(ox - 1, oy, true);
        try_wander(ox + 1, oy, true);
        try_wander(ox - 1, oy + 1, lf0 && df0);
        try_wander(ox, oy + 1, true);
        try_wander(ox + 1, oy + 1, rf0 && df0);
        if (count == 0) return {};
        return choices[static_cast<std::size_t>(random.integer(0, count, true))];
    }

    // 3. Targeted Move O(1) adjacent target fast path (distance 1):
    // Visiting in exact (dy = -1..1, dx = -1..1) order guarantees minimum pack_cell(nx, ny)!
    {
        const Selector &sel = *target_sel;
        auto check_adj_target = [&](int nx, int ny, bool diag_ok) -> std::optional<Step> {
            if (!diag_ok || nx < 0 || nx >= w || ny < 0 || ny >= h) return {};
            const std::uint64_t bit = std::uint64_t{1} << nx;
            if ((sdef.enabled_rows[ny] & bit) == 0) return {};
            if ((sp.occupied_rows[ny] & bit) == 0) return {};
            const std::size_t idx = static_cast<std::size_t>(ny) * w + nx;
            const DefIdx d = sp.cell_defs[idx];
            if (d == kNoDef || !cfg_.matches(d, sel)) return {};
            const Slot occ = sp.cells[idx];
            if (occ == kNoSlot || world.item_hold(occ) != 0) return {};
            return Step{{static_cast<std::uint64_t>(nx), static_cast<std::uint64_t>(ny)}, occ};
        };
        if (auto r = check_adj_target(ox - 1, oy - 1, lf0 && uf0)) return r;
        if (auto r = check_adj_target(ox, oy - 1, true)) return r;
        if (auto r = check_adj_target(ox + 1, oy - 1, rf0 && uf0)) return r;
        if (auto r = check_adj_target(ox - 1, oy, true)) return r;
        if (auto r = check_adj_target(ox + 1, oy, true)) return r;
        if (auto r = check_adj_target(ox - 1, oy + 1, lf0 && df0)) return r;
        if (auto r = check_adj_target(ox, oy + 1, true)) return r;
        if (auto r = check_adj_target(ox + 1, oy + 1, rf0 && df0)) return r;
    }

    /* Targeted Move beyond adjacent cells uses a breadth-first search over occupancy rows. */
    std::array<std::uint64_t, 64> free_rows;
    std::array<std::uint64_t, 64> visited_rows;
    std::array<std::uint64_t, 64> target_rows;
    for (int y = 0; y < h; ++y) {
        free_rows[y] = sdef.enabled_rows[y] & ~sp.occupied_rows[y];
        visited_rows[y] = 0;
        target_rows[y] = 0;
    }
    free_rows[oy] |= (std::uint64_t{1} << ox);

    // Mark all unheld matching target endpoints in target_rows.
    bool has_target = false;
    const Selector &sel = *target_sel;
    if (sel.kind == SelectorKind::item) {
        const DefIdx want = sel.target.idx;
        for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
            if (s == source_slot || world.item_def(s) != want || world.item_hold(s) != 0) continue;
            const auto loc = world.item_loc(s);
            const std::uint64_t bit = std::uint64_t{1} << loc.x;
            if (sdef.enabled_rows[loc.y] & bit) {
                target_rows[loc.y] |= bit;
                has_target = true;
            }
        }
    } else {
        for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
            if (s == source_slot || world.item_hold(s) != 0) continue;
            if (!cfg_.matches(world.item_def(s), sel)) continue;
            const auto loc = world.item_loc(s);
            const std::uint64_t bit = std::uint64_t{1} << loc.x;
            if (sdef.enabled_rows[loc.y] & bit) {
                target_rows[loc.y] |= bit;
                has_target = true;
            }
        }
    }
    if (!has_target) return {};

    // Seed layer 1 directly with free neighbors of origin (preserving exact (dy, dx) first-step order).
    visited_rows[oy] |= (std::uint64_t{1} << ox);
    std::size_t head = 0;
    std::size_t tail = 0;
    auto seed = [&](int nx, int ny, bool diag_ok) {
        if (!diag_ok || nx < 0 || nx >= w || ny < 0 || ny >= h) return;
        const std::uint64_t bit = std::uint64_t{1} << nx;
        if ((free_rows[ny] & bit) == 0) return;
        visited_rows[ny] |= bit;
        const std::uint16_t c = pack_cell(static_cast<std::uint64_t>(nx), static_cast<std::uint64_t>(ny));
        queue_[tail++] = {c, c};
    };
    seed(ox - 1, oy - 1, lf0 && uf0);
    seed(ox, oy - 1, true);
    seed(ox + 1, oy - 1, rf0 && uf0);
    seed(ox - 1, oy, true);
    seed(ox + 1, oy, true);
    seed(ox - 1, oy + 1, lf0 && df0);
    seed(ox, oy + 1, true);
    seed(ox + 1, oy + 1, rf0 && df0);

    while (head < tail) {
        const std::size_t layer_end = tail;
        bool found = false;
        std::uint16_t best_target = 0;
        std::uint16_t best_first = 0;

        while (head < layer_end) {
            const QueueEntry cur = queue_[head++];
            const int cx = static_cast<int>(cur.cell & 63U);
            const int cy = static_cast<int>(cur.cell >> 6U);
            const std::uint64_t row_cur = free_rows[cy];
            const bool lf = (cx > 0) && ((row_cur & (std::uint64_t{1} << (cx - 1))) != 0);
            const bool rf = (cx + 1 < w) && ((row_cur & (std::uint64_t{1} << (cx + 1))) != 0);
            const bool uf = (cy > 0) && ((free_rows[cy - 1] & (std::uint64_t{1} << cx)) != 0);
            const bool df = (cy + 1 < h) && ((free_rows[cy + 1] & (std::uint64_t{1} << cx)) != 0);

            auto expand = [&](int nx, int ny, bool diag_ok) {
                if (!diag_ok || nx < 0 || nx >= w || ny < 0 || ny >= h) return;
                const std::uint64_t bit = std::uint64_t{1} << nx;
                if (visited_rows[ny] & bit) return;
                if (target_rows[ny] & bit) {
                    const std::uint16_t nc =
                        pack_cell(static_cast<std::uint64_t>(nx), static_cast<std::uint64_t>(ny));
                    if (!found || nc < best_target) {
                        found = true;
                        best_target = nc;
                        best_first = cur.first;
                    }
                    return;
                }
                if ((free_rows[ny] & bit) == 0) return;
                visited_rows[ny] |= bit;
                queue_[tail++] = {
                    pack_cell(static_cast<std::uint64_t>(nx), static_cast<std::uint64_t>(ny)),
                    cur.first,
                };
            };

            expand(cx - 1, cy - 1, lf && uf);
            expand(cx, cy - 1, true);
            expand(cx + 1, cy - 1, rf && uf);
            expand(cx - 1, cy, true);
            expand(cx + 1, cy, true);
            expand(cx - 1, cy + 1, lf && df);
            expand(cx, cy + 1, true);
            expand(cx + 1, cy + 1, rf && df);
        }
        if (found) return Step{unpack_cell(best_first), kNoSlot};
    }
    return {};
}

} // namespace neon
