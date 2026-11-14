#include "outcome/service/order_outcome.hpp"

#include "game_config/schema/game_config.hpp"
#include <stdexcept>

namespace serakki {
OutcomeStatus apply_order(RuntimeDraft &draft, const ResolvedOrder &order,
                          const PreparedTable &table, const GameConfig &config,
                          RuntimeIdentity &identity, ConditionEvaluator &conditions,
                          MaterialAllocationScratch &materials, EngineProfile *profile) {
    if (order.self_item_id.present() && !draft.state.find_item(order.self_item_id))
        return {};
    for (const auto &candidate : table.order_candidates(order.candidates)) {
        const auto live = draft.state.find_item(candidate.id);
        if (!live || draft.state.item(*live).item_uid != candidate.item_uid)
            continue;
        if (!order.subject_state || !order.condition_context_state)
            throw std::logic_error("Captured Order has no version-local Condition ownership");
        const LineConditionContext context{table.condition_snapshot, *order.subject_state,
                                           candidate, candidate.location(),
                                           *order.condition_context_state};
        auto started = start_line(draft, candidate.id, config.symbols().text(order.production_uid),
                                  config, identity, conditions, materials, &context, profile);
        if (started)
            return {};
        if (std::holds_alternative<LineRunUnavailable>(started.error()))
            continue;
        auto failure = std::get<OutcomeFailure>(std::move(started.error()));
        if (std::holds_alternative<ItemHeldFailure>(failure.reason) ||
            std::holds_alternative<JobOwnerBusyFailure>(failure.reason))
            continue;
        return std::unexpected{std::move(failure)};
    }
    return std::unexpected{OutcomeFailure{OrderUnavailableFailure{order.production_uid},
                                          "No captured Production candidate can start."}};
}
} // namespace serakki
