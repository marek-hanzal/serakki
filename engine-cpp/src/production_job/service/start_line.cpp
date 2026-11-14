#include "production_job/service/start_line.hpp"

#include "condition/service/evaluate_runtime_condition.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "runtime_identity/service/issue_identity.hpp"

namespace serakki {
EngineError line_start_error(LineStartFailure failure, const GameConfig &config,
                             const std::shared_ptr<RuntimeMemory> &memory) {
    if (auto *block = std::get_if<OutcomeFailure>(&failure))
        return outcome_error(std::move(*block), config, memory);
    const auto &reason = std::get<LineRunUnavailable>(failure);
    nlohmann::ordered_json data = {{"ownerItemId", reason.owner_item_id.text()},
                                   {"productionUid", config.symbols().text(reason.production_uid)},
                                   {"reason", reason.reason == LineRunFailure::input_unavailable
                                                  ? "input-unavailable"
                                                  : "disabled"}};
    if (reason.reason == LineRunFailure::input_unavailable)
        data["inputIndex"] = reason.input_index;
    return EngineError::domain(DomainTag::line_run_unavailable, std::move(data),
                               "Production cannot start.");
}

std::expected<RuntimeJob, LineStartFailure>
start_line(RuntimeDraft &draft, const IdentityText &owner_id, std::string_view production_uid,
           const GameConfig &config, RuntimeIdentity &identity, ConditionEvaluator &conditions,
           MaterialAllocationScratch &materials, const LineConditionContext *context,
           EngineProfile *profile) {
    const auto handle = draft.state.find_item(owner_id);
    if (!handle)
        throw EngineError::missing_item(owner_id, "Production owner is missing.");
    const auto owner = draft.state.item(*handle);
    const auto *definition = config.item(owner.item_uid);
    const auto uid = config.symbols().find(production_uid);
    const auto *line = definition != nullptr && definition->production && uid
                           ? definition->production->line(*uid)
                           : nullptr;
    if (!line)
        throw EngineError::domain(DomainTag::production_line_not_found,
                                  {{"itemId", owner.id.text()}, {"productionUid", production_uid}},
                                  "Production recipe is missing.");
    const auto gate = [&](Symbol condition_uid) {
        if (!condition_uid.present())
            return true;
        const ConditionContext ordinary{draft.state, owner.item_uid, draft.state,     &owner,
                                        owner.id,    draft.state,    owner.location()};
        if (!context)
            return evaluate_runtime_condition(conditions, condition_uid, ordinary, config).active;
        const ConditionContext pinned{
            context->facts,      owner.item_uid,         context->subject_state, &context->subject,
            context->subject.id, context->context_state, context->origin};
        return evaluate_runtime_condition(conditions, condition_uid, pinned, config).active;
    };
    const bool available = gate(line->available);
    const bool run_while = gate(line->run_while);
    auto plans = [&] {
        ProfileScope scope(profile, ProfileOperation::material_allocation, 0, line->uid.index);
        auto resolved =
            resolve_inputs(draft.state, owner, *line, config, materials, draft.memory());
        scope.work_units(resolved.candidate_visits);
        return resolved;
    }();
    if (auto control = check_available(owner); !control)
        return std::unexpected{LineStartFailure{std::move(control.error())}};
    for (std::size_t index = 0; index < draft.state.jobs.size(); ++index) {
        if (draft.state.jobs.at(index).owner_item_id == owner_id) {
            return std::unexpected{
                LineStartFailure{OutcomeFailure{JobOwnerBusyFailure{owner_id, draft.state.jobs},
                                                "Production owner already has paid work."}}};
        }
    }
    if (!available)
        return std::unexpected{
            LineStartFailure{LineRunUnavailable{owner_id, line->uid, LineRunFailure::disabled}}};
    if (!run_while)
        return std::unexpected{LineStartFailure{
            LineRunUnavailable{owner_id, line->uid, LineRunFailure::run_while_disabled}}};
    if (plans.unavailable)
        return std::unexpected{LineStartFailure{LineRunUnavailable{
            owner_id, line->uid, LineRunFailure::input_unavailable, *plans.unavailable}}};
    RuntimeJob job{IdentityText::prefixed("job:", issue_identity(identity), draft.memory()),
                   owner.id, line->uid, line->runtime_ms, line->runtime_ms};
    draft.state.jobs.push_back(job);
    draft.touch();
    const auto payment_start = draft.facts.size();
    auto paid = apply_inputs(draft, plans, config);
    if (!paid)
        return std::unexpected{LineStartFailure{std::move(paid.error())}};
    for (std::size_t index = 0; index < draft.state.jobs.size(); ++index) {
        if (draft.state.jobs.at(index).id == job.id) {
            draft.facts.insert(draft.facts.begin() + static_cast<std::ptrdiff_t>(payment_start),
                               EngineFact{JobAdmitted{
                                   {owner.space, job.id, owner.id, owner.item_uid, line->uid}}});
            break;
        }
    }
    return job;
}
} // namespace serakki
