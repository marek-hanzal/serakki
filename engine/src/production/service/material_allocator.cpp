#include "production/service/material_allocator.hpp"

#include "game_error/error/failure.hpp"

#include <algorithm>
#include <cstdlib>
#include <numeric>
#include <stdexcept>
#include <tuple>

namespace serakki {
    namespace {
        std::uint8_t distance(BoardLocation origin, BoardLocation point) {
            const auto dx = origin.x > point.x ? origin.x - point.x : point.x - origin.x;
            const auto dy = origin.y > point.y ? origin.y - point.y : point.y - origin.y;
            return static_cast<std::uint8_t>(std::max(dx, dy));
        }

        bool within(Reach reach, std::uint8_t distance) {
            switch (reach) {
            case Reach::board:
                return true;
            case Reach::self:
                return distance == 0;
            case Reach::adjacent:
                return distance == 1;
            case Reach::adjacent_or_two:
                return distance == 1 || distance == 2;
            case Reach::two:
                return distance == 2;
            case Reach::away:
                return distance != 0;
            case Reach::world:
                throw std::logic_error("Material admission requires an exact Board reach.");
            }
            std::unreachable();
        }
    } // namespace

    bool MaterialAllocator::selected(const Selector &selector, CatalogSlot definition) const {
        switch (selector.kind) {
        case SelectorKind::any:
            return true;
        case SelectorKind::item:
            return selector.definition.found() && selector.definition.slot == definition;
        case SelectorKind::group: {
            const auto &item = catalog_.item_at(definition);
            if (selector.definition.found())
                return std::ranges::binary_search(item.indexed_groups, selector.definition.slot);
            // Material matching compares authored membership; it has no Condition
            // missing-Group admission probe. Unresolved equal UIDs still compare.
            return std::ranges::any_of(item.groups, [&](const auto &group) {
                return group.uid == selector.definition.uid;
            });
        }
        }
        std::unreachable();
    }

    bool MaterialAllocator::augment(std::size_t input) {
        auto &request = requests_[input];
        while (request.next < request.count) {
            const auto source = candidates_[request.begin + request.next++];
            if (owners_[source] == absent) {
                owners_[source] = input;
                ++request.assigned;
                return true;
            }
        }
        if (search_stamp_ == std::numeric_limits<std::uint32_t>::max()) {
            for (auto &entry : requests_)
                entry.visited = 0;
            search_stamp_ = 0;
        }
        ++search_stamp_;
        pending_.clear();
        pending_.push_back(input);
        request.visited = search_stamp_;
        request.previous = absent;
        for (std::size_t cursor = 0; cursor < pending_.size(); ++cursor) {
            const auto slot = pending_[cursor];
            const auto row = requests_[slot];
            for (std::size_t offset = 0; offset < row.count; ++offset) {
                const auto source = candidates_[row.begin + offset];
                const auto owner = owners_[source];
                if (owner == absent) {
                    auto destination = slot;
                    auto available = source;
                    for (;;) {
                        owners_[available] = destination;
                        const auto previous = requests_[destination].previous;
                        if (previous == absent)
                            break;
                        available = requests_[destination].through;
                        destination = previous;
                    }
                    ++requests_[input].assigned;
                    return true;
                }
                if (requests_[owner].visited != search_stamp_) {
                    auto &next = requests_[owner];
                    next.visited = search_stamp_;
                    next.previous = slot;
                    next.through = source;
                    pending_.push_back(owner);
                }
            }
        }
        return false;
    }

    void MaterialAllocator::admit(const CatalogRecipe &recipe) {
        claims_.clear();
        for (const auto &input : recipe.materials)
            if (!input.quantity)
                throw Failure(FailureCode::runtime, "Material quantity must be positive.");
    }

    std::uint64_t MaterialAllocator::count_single(const WorldRead &current, ItemHandle owner,
                                                  const CatalogMaterial &material) const {
        const auto origin = current.location(owner);
        const auto room = current.find_room(origin.space);
        if (!room)
            throw std::logic_error("A live Production owner lost its Board.");
        const auto eligible = [&](ItemHandle item) {
            return item != owner && !current.hold(item) &&
                   selected(material.query.selector, current.item_definition_slot(item));
        };
        const auto reach = material.query.reach;
        std::uint64_t count = 0;
        if (reach == Reach::board || reach == Reach::away || !current.board_indexed(*room)) {
            // Provisional Boards can contain multiple actual Item rows at the same coordinates.
            for (auto item = current.first_item(*room); item.slot != no_slot;
                 item = current.next_local_item(item)) {
                if (!eligible(item))
                    continue;
                if (reach != Reach::board &&
                    !within(reach, distance(origin, current.location(item))))
                    continue;
                if (++count == material.quantity)
                    break;
            }
            return count;
        }

        // On an indexed Board the consumer is the only possible occupant of its cell.
        if (reach == Reach::self)
            return 0;
        const int radius = reach == Reach::adjacent ? 1 : 2;
        const auto &board = catalog_.space_at(current.room_active_definition(*room));
        const int cx = static_cast<int>(origin.x), cy = static_cast<int>(origin.y);
        const int last_x = std::min(board.width - 1, cx + radius);
        const int last_y = std::min(board.height - 1, cy + radius);
        for (int y = std::max(0, cy - radius); y <= last_y; ++y) {
            for (int x = std::max(0, cx - radius); x <= last_x; ++x) {
                const int range = std::max(std::abs(x - cx), std::abs(y - cy));
                if (!within(reach, static_cast<std::uint8_t>(range)))
                    continue;
                const auto item = current.occupant_at(*room,
                                                      static_cast<std::uint8_t>(x),
                                                      static_cast<std::uint8_t>(y));
                if (item && eligible(*item) && ++count == material.quantity)
                    return count;
            }
        }
        return count;
    }

    std::optional<std::size_t> MaterialAllocator::match(const WorldRead &current, ItemHandle owner,
                                                        const CatalogRecipe &recipe) {
        stock_.clear();
        candidates_.clear();
        requests_.assign(recipe.materials.size(), {});
        if (recipe.materials.empty())
            return {};

        const auto origin = current.location(owner);
        const auto owner_id = current.item_id(owner);
        const auto room = current.find_room(origin.space);
        if (!room)
            throw std::logic_error("A live Production owner lost its Board.");
        const auto population = current.population_count({}, Reach::board, origin);
        stock_.reserve(static_cast<std::size_t>(population));
        for (auto item = current.first_item(*room); item.slot != no_slot;
             item = current.next_local_item(item)) {
            const auto id = current.item_id(item);
            if (id == owner_id || current.hold(item))
                continue;
            const auto location = current.location(item);
            stock_.push_back({item,
                              id,
                              current.item_definition_slot(item),
                              static_cast<std::uint8_t>(location.x),
                              static_cast<std::uint8_t>(location.y),
                              distance(origin, location)});
        }
        std::ranges::sort(stock_, [](const Source &left, const Source &right) {
            return std::tie(left.distance, left.y, left.x, left.id) <
                   std::tie(right.distance, right.y, right.x, right.id);
        });
        for (std::size_t input = 0; input < recipe.materials.size(); ++input) {
            const auto &material = recipe.materials[input];
            auto &request = requests_[input];
            request.begin = candidates_.size();
            request.quantity = material.quantity;
            for (std::uint32_t source = 0; source < stock_.size(); ++source)
                if (within(material.query.reach, stock_[source].distance) &&
                    selected(material.query.selector, stock_[source].definition))
                    candidates_.push_back(source);
            request.count = candidates_.size() - request.begin;
        }
        owners_.assign(stock_.size(), absent);
        order_.resize(requests_.size());
        std::iota(order_.begin(), order_.end(), std::size_t{0});
        std::ranges::sort(order_, [&](auto first, auto second) {
            return requests_[first].count < requests_[second].count ||
                   (requests_[first].count == requests_[second].count && first < second);
        });
        pending_.reserve(requests_.size());
        for (const auto input : order_)
            while (requests_[input].assigned < requests_[input].quantity)
                if (!augment(input))
                    break;
        for (std::size_t input = 0; input < requests_.size(); ++input)
            if (requests_[input].assigned != requests_[input].quantity)
                return input;
        return {};
    }

    std::optional<std::size_t> MaterialAllocator::resolve_admitted(const WorldRead &current,
                                                                   ItemHandle owner,
                                                                   const CatalogRecipe &recipe) {
        claims_.clear();
        if (const auto shortage = match(current, owner, recipe))
            return shortage;
        claims_.reserve(stock_.size());
        for (std::size_t input = 0; input < requests_.size(); ++input) {
            const auto &request = requests_[input];
            for (std::size_t offset = 0; offset < request.count; ++offset) {
                const auto source = candidates_[request.begin + offset];
                if (owners_[source] == input)
                    claims_.push_back({input, stock_[source].item, stock_[source].id});
            }
        }
        return {};
    }

    bool MaterialAllocator::ready(const WorldRead &current, ItemHandle owner,
                                  const CatalogRecipe &recipe) {
        admit(recipe);
        if (recipe.materials.empty())
            return true;
        if (recipe.materials.size() == 1) {
            const auto &material = recipe.materials.front();
            return count_single(current, owner, material) == material.quantity;
        }
        return !match(current, owner, recipe);
    }

    std::vector<MaterialAllocator::Availability>
    MaterialAllocator::inspect(const WorldRead &current, ItemHandle owner,
                               const CatalogRecipe &recipe) {
        admit(recipe);
        if (recipe.materials.size() == 1) {
            const auto &material = recipe.materials.front();
            const auto available = count_single(current, owner, material);
            return {{available, material.quantity - available, available == material.quantity}};
        }
        static_cast<void>(match(current, owner, recipe));
        std::vector<Availability> result;
        result.reserve(requests_.size());
        for (const auto &request : requests_) {
            const auto available = static_cast<std::uint64_t>(request.assigned);
            result.push_back(
                {available, request.quantity - available, available == request.quantity});
        }
        return result;
    }
} // namespace serakki
