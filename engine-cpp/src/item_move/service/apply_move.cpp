#include "item_move/service/apply_move.hpp"

#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "item_apply_receive/service/apply_interaction.hpp"
#include "item_move/fn/read_move_path.hpp"
#include "item_placement/service/read_geometry.hpp"
#include "runtime_identity/service/issue_identity.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <memory_resource>

namespace serakki {
namespace {
OutcomeStatus blocked(const RuntimeItem &source, MoveFailure reason) {
    return std::unexpected{
        OutcomeFailure{MoveBlockedFailure{source.id, source.item_uid, reason},
                       reason == MoveFailure::no_route ? "no-route" : "no-interaction"}};
}
bool selected_target(const RuntimeItem &item, const Selector &selector, const GameConfig &config) {
    const auto *definition = config.item(item.item_uid);
    if (!definition)
        throw EngineError::missing_item(item.id, "Move target definition is missing.",
                                        config.symbols().text(item.item_uid));
    switch (selector.kind) {
    case SelectorKind::any:
        return true;
    case SelectorKind::item:
        return item.item_uid == selector.uid;
    case SelectorKind::group:
        return std::ranges::find(definition->groups, selector.uid) != definition->groups.end();
    }
    std::unreachable();
}
} // namespace

OutcomeStatus apply_move(RuntimeDraft &draft, const ResolvedMove &movement,
                         const RuntimeState &facts, const GameConfig &config,
                         RuntimeIdentity &identity, ConditionEvaluator &conditions,
                         MaterialAllocationScratch &materials, MovePathScratch &moves,
                         SeededRandom &random, std::uint16_t &remaining_moves,
                         EngineProfile *profile, std::uint64_t tick) {
    ProfileScope scope{profile, ProfileOperation::move, tick};
    const auto handle = draft.state.find_item(movement.owner_item_id);
    if (!handle || draft.state.item(*handle).item_uid != movement.owner_item_uid)
        return {};
    const auto source = draft.state.item(*handle);
    auto available = check_available(source);
    if (!available)
        return available;
    if (remaining_moves == 0)
        return {};
    --remaining_moves;
    const auto ticket = random.next_f64();
    const auto geometry = read_geometry(draft.state, source.space, config);
    if (!geometry)
        return std::unexpected{geometry.error()};
    // Only this pinned pre-contact population may interpret path endpoint ordinals.
    const auto population = draft.state;
    std::pmr::vector<Position> claims{draft.memory().get()};
    std::pmr::vector<MoveTarget> endpoints{draft.memory().get()};
    for (std::size_t ordinal = 0; ordinal < population.item_count(); ++ordinal) {
        const auto &item = population.item(ordinal);
        if (item.space != source.space || item.id == source.id)
            continue;
        const auto origin = source.position();
        const auto position = item.position();
        const auto dx = origin.x > position.x ? origin.x - position.x : position.x - origin.x;
        const auto dy = origin.y > position.y ? origin.y - position.y : position.y - origin.y;
        if (!movement.target && (dx > 1 || dy > 1))
            continue;
        claims.push_back(position);
        if (!item.is_available())
            continue;
        const bool selected = movement.target
                                  ? selected_target(item, *movement.target, config)
                                  : select_interaction(source, item, config).has_value();
        if (!selected)
            continue;
        if (ordinal > std::numeric_limits<std::uint32_t>::max())
            throw std::length_error("Move endpoint ordinal exceeds pinned population capacity");
        endpoints.push_back({static_cast<std::uint32_t>(ordinal), position});
    }
    const auto plan = read_move_path(
        *geometry, source.position(), claims,
        {movement.target ? MoveGoal::Kind::nearest : MoveGoal::Kind::wander, endpoints}, moves);
    MoveStep step;
    if (const auto *target = std::get_if<TargetMove>(&plan)) {
        step = target->step;
        scope.work_units(target->visited_cells);
    } else if (const auto *wander = std::get_if<WanderMove>(&plan)) {
        scope.work_units(wander->visited_cells);
        if (wander->count == 0)
            return blocked(source, MoveFailure::no_route);
        const auto suffix = seed_ticket(ticket);
        constexpr std::string_view prefix = "serakki:move-step:v1:";
        std::array<char, prefix.size() + 64> seed;
        std::copy(prefix.begin(), prefix.end(), seed.begin());
        std::copy(suffix.view().begin(), suffix.view().end(), seed.begin() + prefix.size());
        SeededRandom selection{{seed.data(), prefix.size() + suffix.size}, draft.memory()};
        const auto choice =
            static_cast<std::size_t>(std::floor(selection.next_f64() * wander->count));
        step = wander->steps[std::min(choice, static_cast<std::size_t>(wander->count - 1))];
    } else {
        scope.work_units(std::get<BlockedMove>(plan).visited_cells);
        return blocked(source, MoveFailure::no_route);
    }
    if (!geometry->is_cell(step.position))
        return blocked(source, MoveFailure::no_route);
    const BoardLocation location{source.space, step.position};
    const GameEvent moved{ItemMoved{source.id, source.item_uid, source.location(), location}};
    if (!step.contact_item_ordinal) {
        auto live = source;
        live.x = static_cast<std::uint8_t>(step.position.x);
        live.y = static_cast<std::uint8_t>(step.position.y);
        live.revision =
            IdentityText::prefixed("revision:", issue_identity(identity), draft.memory());
        write_item(draft, *handle, std::move(live));
        draft.facts.emplace_back(moved);
        draft.facts.emplace_back(GameEvent{
            ItemPlaced{source.id, source.item_uid, source.id, source.location(), location}});
        return {};
    }
    const auto &contact_id = population.item(*step.contact_item_ordinal).id;
    const RuntimeItem *target = nullptr;
    // A neighboring occurrence may alias an earlier distant occurrence on this
    // Board; a global ID lookup would incorrectly prefer an alias on another Board.
    for (std::size_t ordinal = 0; ordinal < population.item_count(); ++ordinal) {
        const auto &item = population.item(ordinal);
        if (item.space == source.space && item.id == contact_id) {
            target = &item;
            break;
        }
    }
    if (!target)
        return blocked(source, MoveFailure::no_route);
    const auto selected = select_interaction(source, *target, config);
    if (!selected)
        return blocked(source, MoveFailure::no_interaction);
    const auto fact_start = draft.facts.size();
    auto status = apply_interaction(draft, {facts, population, source, *target, *selected}, config,
                                    identity, conditions, materials, moves, profile, tick);
    if (!status)
        return status;
    draft.facts.insert(draft.facts.begin() + static_cast<std::ptrdiff_t>(fact_start),
                       EngineFact{moved});
    draft.facts.insert(
        draft.facts.begin() + static_cast<std::ptrdiff_t>(fact_start + 1),
        EngineFact{GameEvent{ItemInteracted{
            source.space, source.id, target->id, source.item_uid, target->item_uid,
            selected->header.uid, selected->header.on, InteractionVia::move, target->location()}}});
    return {};
}
} // namespace serakki
