#include "item_apply_receive/service/apply_interaction.hpp"

#include "condition/service/evaluate_runtime_condition.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/service/read_prepared.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "outcome/service/execute_table.hpp"
#include "outcome/service/prepare_table.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

#include <array>
#include <charconv>
#include <string>

namespace serakki {
namespace {
struct PreparedBranch {
    InteractionBranch branch;
    RuntimeItem subject;
    PreparedTable table;
};
} // namespace

OutcomeStatus apply_interaction(RuntimeDraft &draft, const InteractionApply &props,
                                const GameConfig &config, RuntimeIdAllocator &identity,
                                ConditionEvaluator &conditions,
                                MaterialAllocationScratch &materials, MovePathScratch &moves,
                                SeededRandom &random, EngineProfile *profile, std::uint64_t tick) {
    ProfileScope scope{profile, ProfileOperation::interaction, tick};
    const auto &source = props.source;
    const auto &target = props.target;
    for (const auto *captured : {&source, &target}) {
        const auto live = draft.state.find_item(captured->id);
        auto available = check_available(live ? draft.state.item(*live) : *captured);
        if (!available)
            return available;
    }
    const auto &selected = props.selected;
    if (!selected.rule)
        throw std::invalid_argument("Interaction selection requires its Config rule");
    const auto &header = selected.header;
    const auto &owner = header.on == InteractionOn::apply ? source : target;
    const auto interaction_snapshot = draft.state;
    std::array<std::optional<PreparedBranch>, 2> prepared;
    const std::array order =
        header.on == InteractionOn::apply
            ? std::array{InteractionBranch::dragged, InteractionBranch::target}
            : std::array{InteractionBranch::target, InteractionBranch::dragged};
    std::size_t count = 0;
    for (const auto branch : order) {
        const auto &program =
            branch == InteractionBranch::dragged ? selected.rule->dragged : selected.rule->receiver;
        if (!program)
            continue;
        const auto &subject = branch == InteractionBranch::dragged ? source : target;
        const auto available = read_prepared(program->available, config);
        if (available.present()) {
            auto condition = evaluate_runtime_condition(conditions, available,
                                                        {props.condition_snapshot, owner.item_uid,
                                                         props.subject_state, &subject, subject.id,
                                                         interaction_snapshot, subject.location()},
                                                        config, true);
            if (!condition.active)
                return std::unexpected{OutcomeFailure{
                    InteractionUnavailableFailure{
                        header.uid, source.id, target.id, selected.index, branch, {}, condition},
                    "Selected interaction is unavailable."}};
        }
        const TableContext context{owner.item_uid,     props.subject_state, subject,
                                   subject.location(), target.location(),   interaction_snapshot,
                                   target.id};
        prepared[count++].emplace(
            PreparedBranch{branch, subject,
                           prepare_table(props.condition_snapshot, context, *program, config,
                                         conditions, random, draft.memory(), profile, tick)});
    }
    auto candidate = draft.fork();
    if (const auto handle = candidate.state.find_item(owner.id)) {
        auto live = candidate.state.item(*handle);
        live.revision = identity.issue();
        write_item(candidate, *handle, live);
    }
    for (std::size_t index = 0; index < count; ++index) {
        const auto &entry = prepared[index];
        if (!entry)
            throw std::logic_error("Prepared interaction branch is missing");
        const auto &branch = *entry;
        const auto handle = candidate.state.find_item(branch.subject.id);
        if (!handle || candidate.state.item(*handle).item_uid != branch.subject.item_uid)
            return std::unexpected{
                OutcomeFailure{InteractionUnavailableFailure{header.uid,
                                                             source.id,
                                                             target.id,
                                                             selected.index,
                                                             branch.branch,
                                                             branch.subject.id,
                                                             {false, {}, {}, {}}},
                               "Selected interaction is unavailable."}};
        auto status = execute_table(candidate, branch.table, config, identity, conditions,
                                    materials, moves, random, profile, tick);
        if (!status)
            return status;
    }
    draft.adopt(std::move(candidate));
    scope.work_units(count);
    return {};
}
} // namespace serakki
