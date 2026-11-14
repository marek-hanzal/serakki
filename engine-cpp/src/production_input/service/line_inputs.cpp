#include "production_input/service/line_inputs.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/force_remove_item.hpp"

#include <algorithm>
#include <limits>
#include <string_view>
#include <tuple>
#include <unordered_map>
#include <unordered_set>

namespace serakki {
InputPlans resolve_inputs(const RuntimeState &state, const RuntimeItem &owner,
                          const ProductionLine &line, const GameConfig &config,
                          MaterialAllocationScratch &scratch,
                          const std::shared_ptr<RuntimeMemory> &memory) {
    InputPlans plans(memory.get());
    if (line.input.empty())
        return plans;
    if (state.item_count() > std::numeric_limits<std::uint32_t>::max()) {
        throw std::length_error("Material population exceeds runtime ordinal storage");
    }
    std::pmr::unordered_map<std::string_view, std::uint32_t> identities(memory.get());
    identities.reserve(state.item_count());
    for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
        identities.try_emplace(state.item(ordinal).id.text(), static_cast<std::uint32_t>(ordinal));
    }
    std::pmr::vector<std::pmr::vector<std::uint32_t>> candidates(memory.get());
    candidates.reserve(line.input.size());
    for (const auto &input : line.input) {
        if (input.quantity == 0) {
            throw EngineError(ErrorCode::invalid_runtime, "Material quantity must be positive.");
        }
        auto &selected = candidates.emplace_back();
        for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
            ++plans.candidate_visits;
            const auto &item = state.item(ordinal);
            if (item.id == owner.id || !item.is_available() ||
                !matches_distance(input.query.distance, owner.space, owner.position(), item.space,
                                  item.position()))
                continue;
            const auto *definition = config.item(item.item_uid);
            if (!definition)
                throw EngineError(ErrorCode::invalid_runtime, "Material definition is missing.");
            bool matches = false;
            switch (input.query.selector.kind) {
            case SelectorKind::any:
                matches = true;
                break;
            case SelectorKind::item:
                matches = item.item_uid == input.query.selector.uid;
                break;
            case SelectorKind::group:
                matches = std::ranges::find(definition->groups, input.query.selector.uid) !=
                          definition->groups.end();
                break;
            }
            if (matches)
                selected.push_back(static_cast<std::uint32_t>(ordinal));
        }
        const auto rank = [&](const RuntimeItem &item) {
            const auto dx = owner.x > item.x ? owner.x - item.x : item.x - owner.x;
            const auto dy = owner.y > item.y ? owner.y - item.y : item.y - owner.y;
            return std::tuple{std::max(dx, dy), item.y, item.x};
        };
        std::sort(selected.begin(), selected.end(), [&](auto first, auto second) {
            const auto &left = state.item(first), &right = state.item(second);
            if (rank(left) != rank(right))
                return rank(left) < rank(right);
            const auto order = left.id <=> right.id;
            return order != 0 ? order < 0 : first < second;
        });
        for (auto &ordinal : selected)
            ordinal = identities.at(state.item(ordinal).id.text());
    }
    std::pmr::vector<MaterialSlot> slots(memory.get());
    slots.reserve(line.input.size());
    for (std::size_t index = 0; index < line.input.size(); ++index) {
        slots.push_back({candidates[index], line.input[index].quantity});
    }
    const auto allocated = allocate_materials(slots, scratch);
    for (std::size_t index = 0; index < allocated.size(); ++index) {
        const auto ids = allocated[index].item_ordinals;
        if (static_cast<std::uint64_t>(ids.size()) != line.input[index].quantity &&
            !plans.unavailable) {
            plans.unavailable = index;
        }
        if (plans.item_ids.size() > std::numeric_limits<std::uint32_t>::max() ||
            ids.size() > std::numeric_limits<std::uint32_t>::max() - plans.item_ids.size()) {
            throw std::length_error("Material payment receipt exceeds runtime range storage");
        }
        const StorageRange range{static_cast<std::uint32_t>(plans.item_ids.size()),
                                 static_cast<std::uint32_t>(ids.size())};
        for (const auto ordinal : ids)
            plans.item_ids.push_back(state.item(ordinal).id);
        plans.plans.push_back({owner.id, line.uid, index, range});
    }
    return plans;
}

OutcomeStatus apply_inputs(RuntimeDraft &draft, const InputPlans &plans, const GameConfig &config) {
    std::pmr::unordered_set<std::string_view> claimed(draft.memory().get());
    const auto failure = [](const InputPlan &plan, const IdentityText &id,
                            InputPlanFailure reason) {
        return std::unexpected{
            OutcomeFailure{InputRunPlanFailure{plan.owner_item_id, plan.production_uid,
                                               plan.input_index, id, reason},
                           "Material cohort is stale or duplicated."}};
    };
    for (const auto &plan : plans.plans) {
        for (std::size_t offset = 0; offset < plan.items.count; ++offset) {
            const auto &id = plans.item_ids[static_cast<std::size_t>(plan.items.begin) + offset];
            const auto first = draft.state.find_item(id);
            const bool available = first && draft.state.item(*first).is_available();
            if (!claimed.insert(id.text()).second || !available)
                return failure(plan, id, InputPlanFailure::stale_or_duplicated);
        }
    }
    for (const auto &plan : plans.plans) {
        for (std::size_t offset = 0; offset < plan.items.count; ++offset) {
            const auto &id = plans.item_ids[static_cast<std::size_t>(plan.items.begin) + offset];
            const auto handle = draft.state.find_item(id);
            if (!handle)
                return failure(plan, id, InputPlanFailure::retired);
            const auto item = draft.state.item(*handle);
            auto removed = force_remove_item(draft, id, std::nullopt, config);
            if (!removed)
                return removed;
            draft.facts.emplace_back(GameEvent{ItemConsumed{item.space, item.id, plan.owner_item_id,
                                                            item.item_uid, item.location()}});
        }
    }
    return {};
}
} // namespace serakki
