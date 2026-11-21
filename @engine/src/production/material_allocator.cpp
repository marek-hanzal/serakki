// long-file: 312 lines; radius-bounded material collection, deterministic ranking, and BFS augmenting-path disjoint matching.
#include "production/material_allocator.hpp"

#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "board-location/schema/location.hpp"
#include "location/schema/location.hpp"

#include <algorithm>
#include <cstdlib>
#include <limits>
#include <numeric>
#include <stdexcept>
#include <tuple>
#include <array>
#include <compare>
#include <string>
// The integer std::abs overload comes from <cstdlib>.
// IWYU pragma: no_include <cmath>

namespace neon {

using BoardLocation = serakki::board::location::Location;

namespace {

std::uint8_t chebyshev(BoardLocation a, BoardLocation b) noexcept {
    const auto dx = a.position.x > b.position.x ? a.position.x - b.position.x : b.position.x - a.position.x;
    const auto dy = a.position.y > b.position.y ? a.position.y - b.position.y : b.position.y - a.position.y;
    return static_cast<std::uint8_t>(std::max(dx, dy));
}

bool within_reach(Reach r, std::uint8_t d) noexcept {
    switch (r) {
    case Reach::board:
        return true;
    case Reach::self:
        return d == 0;
    case Reach::adjacent:
        return d == 1;
    case Reach::adjacent_or_two:
        return d == 1 || d == 2;
    case Reach::two:
        return d == 2;
    case Reach::away:
        return d != 0;
    case Reach::world:
        return true;
    }
    return false;
}

} // namespace

void MaterialAllocator::admit(const RecipeDef &recipe) {
    claims_.clear();
    for (const auto &m : recipe.materials) {
        if (m.quantity == 0)
            throw Failure(WireErrorCode::invalid_runtime, "Material quantity must be positive.");
    }
}

std::uint64_t
MaterialAllocator::count_single(const World &world, Slot owner_slot, const MaterialReq &req) const {
    const BoardLocation origin = world.item_loc(owner_slot);
    const Slot sp_slot = world.item_space_slot(owner_slot);
    if (sp_slot == kNoSlot) throw std::logic_error("Live Production owner lost its Space.");
    const auto &sp = world.space(sp_slot);

    auto eligible = [&](Slot s) noexcept {
        return s != owner_slot && world.item_hold(s) == 0 &&
               cfg_.matches(world.item_def(s), req.query.selector);
    };

    const Reach r = req.query.reach;
    std::uint64_t count = 0;

    if (r == Reach::board || r == Reach::away || !sp.board_indexed) {
        for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
            if (!eligible(s)) continue;
            if (r != Reach::board && !within_reach(r, chebyshev(origin, world.item_loc(s)))) continue;
            if (++count == req.quantity) return count;
        }
        return count;
    }

    if (r == Reach::self) return 0;
    const int radius = (r == Reach::adjacent) ? 1 : 2;
    const int cx = static_cast<int>(origin.position.x);
    const int cy = static_cast<int>(origin.position.y);
    const int y0 = std::max(0, cy - radius);
    const int y1 = std::min(static_cast<int>(sp.height) - 1, cy + radius);
    const int x0 = std::max(0, cx - radius);
    const int x1 = std::min(static_cast<int>(sp.width) - 1, cx + radius);
    for (int y = y0; y <= y1; ++y) {
        const std::uint64_t row_bits = sp.occupied_rows[y];
        if (!row_bits) continue;
        const Slot *cells = sp.cells.data() + static_cast<std::size_t>(y) * sp.width;
        const int dy = std::abs(y - cy);
        for (int x = x0; x <= x1; ++x) {
            if ((row_bits & (std::uint64_t{1} << x)) == 0) continue;
            const auto d = static_cast<std::uint8_t>(std::max(std::abs(x - cx), dy));
            if (!within_reach(r, d)) continue;
            const Slot occ = cells[x];
            if (occ != kNoSlot && eligible(occ) && ++count == req.quantity) return count;
        }
    }
    return count;
}

bool MaterialAllocator::augment(std::size_t input) {
    auto &req = requests_[input];
    while (req.assigned < req.quantity) {
        // Quick greedy check handled via BFS below; try free candidate directly first.
        bool found_direct = false;
        for (std::size_t off = 0; off < req.count; ++off) {
            const std::uint32_t src = candidates_[req.begin + off];
            if (owners_[src] == kAbsent) {
                owners_[src] = input;
                ++req.assigned;
                found_direct = true;
                return true;
            }
        }
        (void)found_direct;
        break;
    }
    if (stamp_ == std::numeric_limits<std::uint32_t>::max()) {
        for (auto &r : requests_) r.visited = 0;
        stamp_ = 0;
    }
    ++stamp_;
    pending_.clear();
    pending_.push_back(input);
    req.visited = stamp_;
    req.prev = kAbsent;
    for (std::size_t head = 0; head < pending_.size(); ++head) {
        const std::size_t cur = pending_[head];
        const auto &row = requests_[cur];
        for (std::size_t off = 0; off < row.count; ++off) {
            const std::uint32_t src = candidates_[row.begin + off];
            const std::size_t own = owners_[src];
            if (own == kAbsent) {
                std::size_t dst = cur;
                std::uint32_t avail = src;
                for (;;) {
                    owners_[avail] = dst;
                    const std::size_t prev = requests_[dst].prev;
                    if (prev == kAbsent) break;
                    avail = requests_[dst].through;
                    dst = prev;
                }
                ++requests_[input].assigned;
                return true;
            }
            if (requests_[own].visited != stamp_) {
                auto &nxt = requests_[own];
                nxt.visited = stamp_;
                nxt.prev = cur;
                nxt.through = src;
                pending_.push_back(own);
            }
        }
    }
    return false;
}

std::optional<std::size_t>
MaterialAllocator::match(const World &world, Slot owner_slot, const RecipeDef &recipe) {
    stock_.clear();
    candidates_.clear();
    requests_.assign(recipe.materials.size(), {});
    if (recipe.materials.empty()) return {};

    const BoardLocation origin = world.item_loc(owner_slot);
    const Slot sp_slot = world.item_space_slot(owner_slot);
    if (sp_slot == kNoSlot) throw std::logic_error("Live Production owner lost its Space.");
    const auto &sp = world.space(sp_slot);

    // Check max radius needed across all inputs so local recipes avoid scanning the whole board!
    int max_radius = 0;
    for (const auto &m : recipe.materials) {
        if (m.query.reach == Reach::board || m.query.reach == Reach::away) {
            max_radius = 64;
            break;
        }
        if (m.query.reach == Reach::adjacent) max_radius = std::max(max_radius, 1);
        else if (m.query.reach == Reach::adjacent_or_two || m.query.reach == Reach::two)
            max_radius = std::max(max_radius, 2);
    }

    if (sp.board_indexed && max_radius <= 2 && max_radius > 0) {
        const int cx = static_cast<int>(origin.position.x);
        const int cy = static_cast<int>(origin.position.y);
        const int y0 = std::max(0, cy - max_radius);
        const int y1 = std::min(static_cast<int>(sp.height) - 1, cy + max_radius);
        const int x0 = std::max(0, cx - max_radius);
        const int x1 = std::min(static_cast<int>(sp.width) - 1, cx + max_radius);
        for (int y = y0; y <= y1; ++y) {
            const std::uint64_t row_bits = sp.occupied_rows[y];
            if (!row_bits) continue;
            const Slot *cells = sp.cells.data() + static_cast<std::size_t>(y) * sp.width;
            for (int x = x0; x <= x1; ++x) {
                if ((row_bits & (std::uint64_t{1} << x)) == 0) continue;
                const Slot s = cells[x];
                if (s == kNoSlot || s == owner_slot || world.item_hold(s) != 0) continue;
                const auto d = static_cast<std::uint8_t>(std::max(std::abs(x - cx), std::abs(y - cy)));
                stock_.push_back(
                    {s, world.item_id(s), world.item_def(s), static_cast<std::uint8_t>(x), static_cast<std::uint8_t>(y), d}
                );
            }
        }
    } else if (max_radius > 0) {
        stock_.reserve(sp.item_count);
        for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
            if (s == owner_slot || world.item_hold(s) != 0) continue;
            const auto loc = world.item_loc(s);
            stock_.push_back(
                {s,
                 world.item_id(s),
                 world.item_def(s),
                 static_cast<std::uint8_t>(loc.position.x),
                 static_cast<std::uint8_t>(loc.position.y),
                 chebyshev(origin, loc)}
            );
        }
    }

    std::ranges::sort(stock_, [](const Source &a, const Source &b) {
        return std::tie(a.dist, a.y, a.x, a.id) < std::tie(b.dist, b.y, b.x, b.id);
    });

    for (std::size_t i = 0; i < recipe.materials.size(); ++i) {
        const auto &m = recipe.materials[i];
        auto &r = requests_[i];
        r.begin = candidates_.size();
        r.quantity = m.quantity;
        for (std::uint32_t si = 0; si < stock_.size(); ++si) {
            if (within_reach(m.query.reach, stock_[si].dist) &&
                cfg_.matches(stock_[si].def_idx, m.query.selector)) {
                candidates_.push_back(si);
            }
        }
        r.count = candidates_.size() - r.begin;
    }

    owners_.assign(stock_.size(), kAbsent);
    order_.resize(requests_.size());
    std::iota(order_.begin(), order_.end(), std::size_t{0});
    std::ranges::sort(order_, [&](std::size_t a, std::size_t b) {
        return requests_[a].count < requests_[b].count ||
               (requests_[a].count == requests_[b].count && a < b);
    });

    pending_.reserve(requests_.size());
    for (std::size_t input : order_) {
        while (requests_[input].assigned < requests_[input].quantity) {
            if (!augment(input)) break;
        }
    }
    for (std::size_t i = 0; i < requests_.size(); ++i) {
        if (requests_[i].assigned != requests_[i].quantity) return i;
    }
    return {};
}

std::optional<std::size_t>
MaterialAllocator::resolve_admitted(const World &world, Slot owner_slot, const RecipeDef &recipe) {
    claims_.clear();
    if (const auto shortage = match(world, owner_slot, recipe)) return shortage;
    claims_.reserve(stock_.size());
    for (std::size_t i = 0; i < requests_.size(); ++i) {
        const auto &r = requests_[i];
        for (std::size_t off = 0; off < r.count; ++off) {
            const std::uint32_t src = candidates_[r.begin + off];
            if (owners_[src] == i) claims_.push_back({i, stock_[src].slot, stock_[src].id});
        }
    }
    return {};
}

bool MaterialAllocator::ready(const World &world, Slot owner_slot, const RecipeDef &recipe) {
    admit(recipe);
    if (recipe.materials.empty()) return true;
    if (recipe.materials.size() == 1) {
        const auto &m = recipe.materials.front();
        return count_single(world, owner_slot, m) == m.quantity;
    }
    return !match(world, owner_slot, recipe).has_value();
}

std::vector<MaterialAllocator::Availability>
MaterialAllocator::inspect(const World &world, Slot owner_slot, const RecipeDef &recipe) {
    admit(recipe);
    if (recipe.materials.size() == 1) {
        const auto &m = recipe.materials.front();
        const std::uint64_t avail = count_single(world, owner_slot, m);
        return {{avail, m.quantity - avail, avail == m.quantity}};
    }
    (void)match(world, owner_slot, recipe);
    std::vector<Availability> out;
    out.reserve(requests_.size());
    for (const auto &r : requests_) {
        out.push_back({r.assigned, r.quantity - r.assigned, r.assigned == r.quantity});
    }
    return out;
}

} // namespace neon
