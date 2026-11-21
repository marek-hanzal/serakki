// long-file: 411 lines; O(1) interaction dispatch, adjacent-target fast path, and L1-resident bitboard 8-way non-corner-cutting BFS routing.
#include "movement/movement.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/random.hpp"
#include "kernel/types.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "location/schema/location.hpp"

#include <array>
#include <cstdint>
#include <limits>
#include <cstddef>
#include <optional>
#include <string>
#include <vector>

namespace neon {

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

bool MovementService::is_free(std::uint8_t x, std::uint8_t y, const SpaceDef &sdef) const noexcept {
    return x < sdef.width && y < sdef.height &&
           ((sdef.enabled_rows[y] & (std::uint64_t{1} << x)) != 0) &&
           ((occ_[y] & (std::uint64_t{1} << x)) == 0);
}

std::optional<MovementService::Step> MovementService::route_step(
    const World &world,
    Slot source_slot,
    const std::optional<Selector> &target_sel,
    Random &random
) {
    const Slot sp_slot = world.item_space_slot(source_slot);
    if (sp_slot == kNoSlot) return {};
    const auto &sp = world.space(sp_slot);
    const auto &sdef = cfg_.space(sp.active_def);
    const serakki::board::location::Location origin = world.item_loc(source_slot);
    if (!sdef.contains(origin.position.x, origin.position.y)) return {};

    const DefIdx src_def = world.item_def(source_slot);
    const int ox = static_cast<int>(origin.position.x);
    const int oy = static_cast<int>(origin.position.y);
    const int w = static_cast<int>(sdef.width);
    const int h = static_cast<int>(sdef.height);

    // Fast path for indexed boards (99.999% of runtime): L1-resident bitboard routing.
    if (sp.board_indexed) {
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

        // 4. Targeted Move distance >= 2: stack-resident bitboard BFS (<= 3 * 512B in L1, zero cells_[4096]!).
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
                const std::uint64_t bit = std::uint64_t{1} << loc.position.x;
                if (sdef.enabled_rows[loc.position.y] & bit) {
                    target_rows[loc.position.y] |= bit;
                    has_target = true;
                }
            }
        } else {
            for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
                if (s == source_slot || world.item_hold(s) != 0) continue;
                if (!cfg_.matches(world.item_def(s), sel)) continue;
                const auto loc = world.item_loc(s);
                const std::uint64_t bit = std::uint64_t{1} << loc.position.x;
                if (sdef.enabled_rows[loc.position.y] & bit) {
                    target_rows[loc.position.y] |= bit;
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

    // Fallback for unindexed provisional boards.
    if (epoch_ == std::numeric_limits<std::uint32_t>::max()) {
        for (auto &c : cells_) {
            c.seen_epoch = 0;
            c.endpoint_epoch = 0;
        }
        epoch_ = 0;
    }
    ++epoch_;

    bool has_endpoint = false;
    occ_.fill(0);
    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        if (s == source_slot) continue;
        const auto loc = world.item_loc(s);
        if (loc.position.x < 64 && loc.position.y < 64) occ_[loc.position.y] |= (std::uint64_t{1} << loc.position.x);
        const auto dx = origin.position.x > loc.position.x ? origin.position.x - loc.position.x
                                                          : loc.position.x - origin.position.x;
        const auto dy = origin.position.y > loc.position.y ? origin.position.y - loc.position.y
                                                          : loc.position.y - origin.position.y;
        if ((target_sel || (dx <= 1 && dy <= 1)) && world.item_hold(s) == 0) {
            const DefIdx d = world.item_def(s);
            const bool ok = target_sel ? cfg_.matches(d, *target_sel) : select_contact(src_def, d).has_value();
            if (ok && sdef.contains(loc.position.x, loc.position.y) &&
                !(loc.position.x == origin.position.x && loc.position.y == origin.position.y)) {
                auto &cell = cells_[pack_cell(loc.position.x, loc.position.y)];
                cell.endpoint_epoch = epoch_;
                cell.endpoint_slot = s;
                has_endpoint = true;
            }
        }
    }

    auto collect_neighbors = [&](std::uint16_t cell, std::array<std::uint16_t, 8> &nb) -> std::uint8_t {
        std::uint8_t cnt = 0;
        const int x = static_cast<int>(cell & 63U);
        const int y = static_cast<int>(cell >> 6U);
        for (int dy = -1; dy <= 1; ++dy) {
            const int ny = y + dy;
            if (ny < 0 || ny >= h) continue;
            const std::uint64_t en = sdef.enabled_rows[ny];
            for (int dx = -1; dx <= 1; ++dx) {
                if (dx == 0 && dy == 0) continue;
                const int nx = x + dx;
                if (nx < 0 || nx >= w) continue;
                if ((en & (std::uint64_t{1} << nx)) == 0) continue;
                if (dx != 0 && dy != 0) {
                    if (!is_free(static_cast<std::uint8_t>(nx), static_cast<std::uint8_t>(y), sdef) ||
                        !is_free(static_cast<std::uint8_t>(x), static_cast<std::uint8_t>(ny), sdef))
                        continue;
                }
                nb[cnt++] = static_cast<std::uint16_t>((ny << 6) | nx);
            }
        }
        return cnt;
    };

    const std::uint16_t start = pack_cell(origin.position.x, origin.position.y);
    std::array<std::uint16_t, 8> nb{};

    if (!target_sel) {
        const std::uint8_t ncnt = collect_neighbors(start, nb);
        std::array<Step, 8> choices{};
        std::size_t count = 0;
        for (std::uint8_t i = 0; i < ncnt; ++i) {
            const std::uint16_t c = nb[i];
            const serakki::grid::Position pt = unpack_cell(c);
            const bool contact = (cells_[c].endpoint_epoch == epoch_);
            if (!contact && !is_free(static_cast<std::uint8_t>(pt.x), static_cast<std::uint8_t>(pt.y), sdef))
                continue;
            choices[count++] = {pt, contact ? cells_[c].endpoint_slot : kNoSlot};
        }
        if (count == 0) return {};
        return choices[static_cast<std::size_t>(random.integer(0, count, true))];
    }

    if (!has_endpoint) return {};

    std::size_t head = 0;
    std::size_t tail = 1;
    queue_[0] = {start, start};
    cells_[start].seen_epoch = epoch_;
    bool first_layer = true;

    while (head < tail) {
        const std::size_t layer_end = tail;
        std::optional<Step> best;
        std::uint16_t best_target = 0;

        while (head < layer_end) {
            const QueueEntry cur = queue_[head++];
            const std::uint8_t ncnt = collect_neighbors(cur.cell, nb);
            for (std::uint8_t i = 0; i < ncnt; ++i) {
                const std::uint16_t next = nb[i];
                if (cells_[next].seen_epoch == epoch_) continue;
                const std::uint16_t first = (cur.cell == start) ? next : cur.first;
                if (cells_[next].endpoint_epoch == epoch_) {
                    if (!best || next < best_target) {
                        best_target = next;
                        best = Step{unpack_cell(first), first_layer ? cells_[next].endpoint_slot : kNoSlot};
                    }
                    continue;
                }
                const auto nx = static_cast<std::uint8_t>(next & 63U);
                const auto ny = static_cast<std::uint8_t>(next >> 6U);
                if (!is_free(nx, ny, sdef)) continue;
                cells_[next].seen_epoch = epoch_;
                queue_[tail++] = {next, first};
            }
        }
        if (best) return best;
        first_layer = false;
    }
    return {};
}

} // namespace neon
