#include "outcome/service/apply_drop.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/create_runtime_item.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "item_placement/service/read_geometry.hpp"
#include "runtime_identity/service/issue_identity.hpp"
#include "space/service/resolve_space_instance.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <tuple>

namespace serakki {
namespace {

OutcomeFailure destination_failure(const IdentityText &owner, DropDestinationReason reason,
                                   std::string_view message,
                                   std::optional<PlacementUnavailableFailure> cause = {}) {
    return {DropDestinationFailure{owner, reason, std::move(cause)}, message};
}

const RuntimeItem *inventory_owner(const RuntimeState &state, const IdentityText &space) {
    for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
        const auto &item = state.item(ordinal);
        if (!item.has_inventories())
            continue;
        for (std::size_t offset = 0; offset < item.inventories.count; ++offset) {
            const auto &binding = state.inventories.at(item.inventories.begin + offset);
            if (binding.instance == space)
                return &item;
        }
    }
    return nullptr;
}

bool owns_destination(const RuntimeState &state, const RuntimeItem *root, const IdentityText &space,
                      std::pmr::memory_resource *memory) {
    std::pmr::vector<const RuntimeItem *> seen{memory};
    auto current = space;
    while (const auto *owner = inventory_owner(state, current)) {
        if (owner == root)
            return true;
        if (std::ranges::find(seen, owner) != seen.end())
            return false;
        seen.push_back(owner);
        current = owner->space;
    }
    return false;
}

struct DropPlacement {
    explicit DropPlacement(std::pmr::memory_resource *memory) : facts(memory) {}
    BoardLocation origin;
    std::pmr::vector<EngineFact> facts;
};

std::expected<DropPlacement, OutcomeFailure>
resolve_destination(RuntimeDraft &draft, const std::optional<ResolvedDropDestination> &destination,
                    const std::optional<DropTarget> &target, const BoardLocation &origin,
                    Placement placement, const GameConfig &config, RuntimeIdentity &identity) {
    DropPlacement result{draft.memory().get()};
    Symbol space_uid;
    IdentityText owner_id;
    if (target) {
        space_uid = target->space_uid;
    } else if (!destination) {
        result.origin = origin;
        return result;
    } else if (const auto *parent = std::get_if<ResolvedDropParent>(&*destination)) {
        const auto *owner = inventory_owner(draft.state, parent->origin_space);
        if (!owner)
            return std::unexpected{
                destination_failure({}, DropDestinationReason::missing_owner, "missing-owner")};
        result.origin = owner->location();
        return result;
    } else if (const auto *previous = std::get_if<ResolvedDropPrevious>(&*destination)) {
        if (!previous->space.present())
            return std::unexpected{destination_failure({}, DropDestinationReason::missing_previous,
                                                       "missing-previous")};
        result.origin.space = previous->space;
    } else if (const auto *global = std::get_if<ResolvedDropSpace>(&*destination)) {
        space_uid = global->space_uid;
    } else {
        const auto &inventory = std::get<ResolvedDropInventory>(*destination);
        owner_id = inventory.owner_item_id;
        space_uid = inventory.space_uid;
        if (!draft.state.find_item(owner_id))
            return std::unexpected{destination_failure(
                owner_id, DropDestinationReason::missing_owner, "missing-owner")};
    }
    if (space_uid.present()) {
        auto resolved = resolve_space_instance(draft, space_uid, owner_id, config, identity);
        if (!resolved)
            return std::unexpected{std::move(resolved.error())};
        auto &instance = *resolved;
        if (!instance) {
            if (!owner_id.present())
                throw std::logic_error("A global Drop destination cannot have a retired owner");
            return std::unexpected{destination_failure(
                owner_id, DropDestinationReason::missing_owner, "missing-owner")};
        }
        result.origin.space = std::move(instance->space);
        result.facts = std::move(instance->facts);
    }
    if (placement == Placement::random) {
        result.origin.position = origin.position;
    } else if (target) {
        result.origin.position = target->position;
    } else {
        auto geometry = read_geometry(draft.state, result.origin.space, config);
        if (!geometry)
            return std::unexpected{std::move(geometry.error())};
        result.origin.position = {geometry->width / 2, geometry->height / 2};
    }
    return result;
}

// Arithmetic follows JS Number, including rounded ties for wide authored anchors.
// Actual Board coordinates remain admitted within 1..64 and exactly representable.
auto rank(Position cell, Position origin) {
    const auto distance = std::abs(static_cast<double>(cell.x) - static_cast<double>(origin.x)) +
                          std::abs(static_cast<double>(cell.y) - static_cast<double>(origin.y));
    return std::tuple{distance, cell.y, cell.x};
}

std::expected<std::pmr::vector<Position>, OutcomeFailure>
locations(const RuntimeState &state, const BoardGeometry &geometry, const BoardLocation &origin,
          Symbol item_uid, std::uint64_t quantity, Placement placement,
          const IdentityText &except_id, SeededRandom &random, std::pmr::memory_resource *memory) {
    if (geometry.width == 0 || geometry.height == 0 || geometry.width > BoardGeometry::max_side ||
        geometry.height > BoardGeometry::max_side)
        throw std::logic_error("Drop geometry exceeds the admitted Board bounds");
    const auto width = static_cast<std::size_t>(geometry.width);
    const auto area = static_cast<std::size_t>(geometry.width * geometry.height);
    std::array<std::uint8_t, BoardGeometry::max_side * BoardGeometry::max_side> flags;
    std::fill_n(flags.begin(), area, std::uint8_t{0});
    for (const auto cell : geometry.mask) {
        if (cell.x < geometry.width && cell.y < geometry.height)
            flags[static_cast<std::size_t>(cell.y) * width + static_cast<std::size_t>(cell.x)] |=
                1U;
    }
    for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
        const auto &item = state.item(ordinal);
        if (item.space == origin.space && (!except_id.present() || item.id != except_id) &&
            item.x < geometry.width && item.y < geometry.height)
            flags[static_cast<std::size_t>(item.y) * width + item.x] |= 2U;
    }
    std::pmr::vector<Position> board{memory}, free{memory}, placed{memory};
    board.reserve(area);
    free.reserve(area);
    for (std::size_t index = 0; index < area; ++index) {
        if ((flags[index] & 1U) != 0)
            continue;
        const Position cell{index % width, index / width};
        board.push_back(cell);
        if ((flags[index] & 2U) == 0)
            free.push_back(cell);
    }
    if (quantity > free.size())
        return std::unexpected{
            OutcomeFailure{PlacementUnavailableFailure{item_uid, origin.space, placement, quantity,
                                                       quantity - free.size()},
                           "board:full"}};
    const auto count = static_cast<std::size_t>(quantity);
    if (placement == Placement::drop) {
        std::ranges::sort(free, [&](Position left, Position right) {
            return rank(left, origin.position) < rank(right, origin.position);
        });
        free.resize(count);
        return free;
    }
    placed.reserve(count);
    for (std::size_t index = 0; index < count; ++index) {
        const auto draw = static_cast<std::size_t>(
            std::floor(random.next_f64() * static_cast<double>(board.size())));
        const auto anchor = board[std::min(draw, board.size() - 1)];
        const auto nearest = std::ranges::min_element(free, [&](Position left, Position right) {
            return rank(left, anchor) < rank(right, anchor);
        });
        placed.push_back(*nearest);
        free.erase(nearest);
    }
    return placed;
}

void append_facts(RuntimeDraft &draft, std::pmr::vector<EngineFact> facts) {
    draft.facts.insert(draft.facts.end(), std::make_move_iterator(facts.begin()),
                       std::make_move_iterator(facts.end()));
}

} // namespace

OutcomeStatus apply_item_drop(RuntimeDraft &draft, const ResolvedItemDrop &drop,
                              const BoardLocation &origin, const IdentityText &origin_item_id,
                              const GameConfig &config, RuntimeIdentity &identity,
                              SeededRandom &random) {
    if (drop.destination) {
        const auto *inventory = std::get_if<ResolvedDropInventory>(&*drop.destination);
        if (inventory && inventory->owner_is_self &&
            !draft.state.find_item(inventory->owner_item_id))
            return {};
    }
    if (drop.quantity == 0)
        throw EngineError{ErrorCode::invalid_runtime, "Drop quantity must be positive."};
    auto destination = resolve_destination(draft, drop.destination, drop.target, origin,
                                           drop.placement, config, identity);
    if (!destination)
        return std::unexpected{std::move(destination.error())};
    if (!config.item(drop.item_uid))
        throw EngineError::domain(DomainTag::item_not_found,
                                  {{"itemUid", config.symbols().text(drop.item_uid)}},
                                  "Drop Item definition is missing.");
    auto geometry = read_geometry(draft.state, destination->origin.space, config);
    if (!geometry)
        return std::unexpected{std::move(geometry.error())};
    auto positions = locations(draft.state, *geometry, destination->origin, drop.item_uid,
                               drop.quantity, drop.placement, {}, random, draft.memory().get());
    if (!positions)
        return std::unexpected{std::move(positions.error())};
    for (const auto position : *positions) {
        auto item = create_runtime_item(draft, drop.item_uid, {destination->origin.space, position},
                                        config, identity);
        draft.facts.emplace_back(
            GameEvent{ItemSpawned{item.id, item.item_uid, origin_item_id, item.location()}});
        static_cast<void>(append_item(draft, std::move(item)));
    }
    append_facts(draft, std::move(destination->facts));
    return {};
}

OutcomeStatus apply_self_drop(RuntimeDraft &draft, const ResolvedSelfDrop &drop,
                              const BoardLocation &origin, const GameConfig &config,
                              RuntimeIdentity &identity, SeededRandom &random) {
    if (!draft.state.find_item(drop.owner_item_id))
        return {};
    auto destination =
        resolve_destination(draft, drop.destination, {}, origin, drop.placement, config, identity);
    if (!destination)
        return std::unexpected{std::move(destination.error())};
    const auto handle = draft.state.find_item(drop.owner_item_id);
    if (!handle)
        throw std::logic_error("Destination initialization retired relocation Self");
    const auto owner = draft.state.item(*handle);
    if (auto available = check_available(owner); !available)
        return available;
    if (owner.has_inventories() &&
        owns_destination(draft.state, &draft.state.item(*handle), destination->origin.space,
                         draft.memory().get()))
        return std::unexpected{destination_failure(
            owner.id, DropDestinationReason::self_inventory, "self-inventory",
            PlacementUnavailableFailure{owner.item_uid, destination->origin.space, drop.placement,
                                        1, 1})};
    auto geometry = read_geometry(draft.state, destination->origin.space, config);
    if (!geometry)
        return std::unexpected{std::move(geometry.error())};
    auto positions = locations(draft.state, *geometry, destination->origin, owner.item_uid, 1,
                               drop.placement, owner.id, random, draft.memory().get());
    if (!positions) {
        if (const auto *capacity =
                std::get_if<PlacementUnavailableFailure>(&positions.error().reason))
            return std::unexpected{
                destination_failure(owner.id, DropDestinationReason::full, "full", *capacity)};
        return std::unexpected{std::move(positions.error())};
    }
    auto relocated = owner;
    relocated.space = destination->origin.space;
    for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
        if (draft.state.spaces.at(index).id == relocated.space) {
            relocated.space = draft.state.spaces.at(index).id;
            break;
        }
    }
    relocated.x = static_cast<std::uint8_t>(positions->front().x);
    relocated.y = static_cast<std::uint8_t>(positions->front().y);
    relocated.revision =
        IdentityText::prefixed("revision:", issue_identity(identity), draft.memory());
    append_facts(draft, std::move(destination->facts));
    // Initialization can change physical storage; exact surviving Self is re-read.
    write_item_aliases(draft, relocated);
    draft.facts.emplace_back(GameEvent{
        ItemPlaced{owner.id, owner.item_uid, owner.id, owner.location(), relocated.location()}});
    return {};
}

RuntimeItem relocate_exact(RuntimeDraft &draft, const IdentityText &item_id,
                           const BoardLocation &location, const GameConfig &config,
                           RuntimeIdentity &identity) {
    const auto handle = draft.state.find_item(item_id);
    if (!handle)
        throw EngineError::missing_item(item_id, "The fixture Item does not exist.");
    const auto owner = draft.state.item(*handle);
    if (auto available = check_available(owner); !available)
        throw outcome_error(std::move(available.error()), config, draft.memory());
    if (owns_destination(draft.state, &draft.state.item(*handle), location.space,
                         draft.memory().get()))
        throw EngineError::domain(DomainTag::exact_placement_unavailable,
                                  {{"reason", "inventory:self"}}, "inventory:self");
    auto geometry = read_geometry(draft.state, location.space, config);
    if (!geometry)
        throw outcome_error(std::move(geometry.error()), config, draft.memory());
    if (!geometry->is_cell(location.position) ||
        !is_free_cell(draft.state, location.space, location.position, item_id))
        throw EngineError::domain(DomainTag::exact_placement_unavailable,
                                  {{"reason", "board:full"}}, "board:full");
    auto moved = owner;
    moved.space = location.space;
    for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
        if (draft.state.spaces.at(index).id == moved.space) {
            moved.space = draft.state.spaces.at(index).id;
            break;
        }
    }
    moved.x = static_cast<std::uint8_t>(location.position.x);
    moved.y = static_cast<std::uint8_t>(location.position.y);
    moved.revision = IdentityText::prefixed("revision:", issue_identity(identity), draft.memory());
    write_item_aliases(draft, moved);
    draft.facts.emplace_back(GameEvent{
        ItemPlaced{owner.id, owner.item_uid, owner.id, owner.location(), moved.location()}});
    return owner;
}

} // namespace serakki
