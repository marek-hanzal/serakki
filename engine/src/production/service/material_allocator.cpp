#include "production/service/material_allocator.hpp"

#include "game_error/error/failure.hpp"

#include <algorithm>
#include <numeric>
#include <stdexcept>
#include <tuple>

namespace serakki {
    namespace {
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

    bool MaterialAllocator::selected(const Selector &selector, const Source &source) const {
        switch (selector.kind) {
        case SelectorKind::any:
            return true;
        case SelectorKind::item:
            return selector.definition.found() && selector.definition.slot == source.definition;
        case SelectorKind::group: {
            const auto &item = catalog_.item_at(source.definition);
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

    std::optional<std::size_t> MaterialAllocator::resolve_admitted(const WorldRead &current,
                                                                   ItemHandle owner,
                                                                   const CatalogRecipe &recipe) {
        claims_.clear();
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
            const auto dx = origin.x > location.x ? origin.x - location.x : location.x - origin.x;
            const auto dy = origin.y > location.y ? origin.y - location.y : location.y - origin.y;
            stock_.push_back({item,
                              id,
                              current.item_definition_slot(item),
                              static_cast<std::uint8_t>(location.x),
                              static_cast<std::uint8_t>(location.y),
                              static_cast<std::uint8_t>(std::max(dx, dy))});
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
                    selected(material.query.selector, stock_[source]))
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

    std::vector<MaterialAllocator::Availability>
    MaterialAllocator::inspect(const WorldRead &current, ItemHandle owner,
                               const CatalogRecipe &recipe) {
        admit(recipe);
        static_cast<void>(resolve_admitted(current, owner, recipe));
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
