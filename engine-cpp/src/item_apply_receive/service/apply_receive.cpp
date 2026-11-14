#include "item_apply_receive/service/apply_receive.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_event/service/write_event.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "item_apply_receive/service/apply_interaction.hpp"

#include <algorithm>

namespace serakki {
ApplyReceiveCommand read_apply_receive_command(const nlohmann::ordered_json &source,
                                               std::shared_ptr<RuntimeMemory> memory) {
    constexpr std::array<std::string_view, 4> fields{"sourceItemId", "sourceRevision",
                                                     "targetItemId", "targetRevision"};
    if (!source.is_object() || source.size() != fields.size())
        throw EngineError(ErrorCode::invalid_message,
                          "Apply/Receive command requires exact participants and revisions.");
    for (const auto &[key, value] : source.items())
        if (std::ranges::find(fields, key) == fields.end() || !value.is_string() ||
            value.get_ref<const std::string &>().empty())
            throw EngineError(ErrorCode::invalid_message,
                              "Apply/Receive command identities must be nonempty strings.");
    auto text = [&](std::string_view field) {
        return IdentityText(source.at(field).get_ref<const std::string &>(), memory);
    };
    return {text(fields[0]), text(fields[1]), text(fields[2]), text(fields[3])};
}

ApplyReceiveResult apply_receive(RuntimeDraft &draft, const RuntimeState &facts,
                                 const ApplyReceiveCommand &command, const GameConfig &config,
                                 RuntimeIdentity &identity, ConditionEvaluator &conditions,
                                 MaterialAllocationScratch &materials, MovePathScratch &moves,
                                 EngineProfile *profile, std::uint64_t tick) {
    if (command.source_item_id == command.target_item_id)
        throw EngineError::domain(DomainTag::interaction_same_item,
                                  nlohmann::ordered_json::object(),
                                  "Interaction requires distinct Items.");
    const auto snapshot = draft.state;
    auto participant = [&](const IdentityText &id) -> RuntimeItem {
        const auto handle = snapshot.find_item(id);
        if (!handle)
            throw EngineError::missing_item(id, "Interaction participant is missing.");
        return snapshot.item(*handle);
    };
    const auto source = participant(command.source_item_id);
    const auto target = participant(command.target_item_id);
    for (const auto &[item, revision] : {std::pair{&source, &command.source_revision},
                                         std::pair{&target, &command.target_revision}}) {
        if (item->revision != *revision)
            throw EngineError::domain(DomainTag::revision_conflict, {{"entityId", item->id.text()}},
                                      "Interaction participant revision is stale.");
    }
    for (const auto *item : {&source, &target}) {
        auto available = check_available(*item);
        if (!available)
            throw outcome_error(available.error(), config, draft.memory());
    }
    const auto selected = select_interaction(source, target, config);
    if (!selected)
        throw EngineError::domain(DomainTag::interaction_rule_not_found,
                                  nlohmann::ordered_json::object(),
                                  "No interaction rule matches the participants.");
    ApplyReceiveResult result;
    result.source_before = capture_item(source, snapshot, draft.memory());
    result.target_before = capture_item(target, snapshot, draft.memory());
    const auto first_fact = draft.facts.size();
    auto status = apply_interaction(draft, {facts, snapshot, source, target, *selected}, config,
                                    identity, conditions, materials, moves, profile, tick);
    if (!status)
        throw outcome_error(status.error(), config, draft.memory());
    result.event = {source.space,
                    source.id,
                    target.id,
                    source.item_uid,
                    target.item_uid,
                    selected->header.uid,
                    selected->header.on,
                    {},
                    {}};
    draft.facts.insert(draft.facts.begin() + static_cast<std::ptrdiff_t>(first_fact),
                       EngineFact{GameEvent{result.event}});
    if (const auto handle = draft.state.find_item(source.id))
        result.source_after = capture_item(draft.state.item(*handle), draft.state, draft.memory());
    if (const auto handle = draft.state.find_item(target.id))
        result.target_after = capture_item(draft.state.item(*handle), draft.state, draft.memory());
    return result;
}

nlohmann::ordered_json write_apply_receive_result(const ApplyReceiveResult &result,
                                                  const GameConfig &config) {
    if (!result.source_before || !result.target_before)
        throw std::invalid_argument("Apply/Receive result requires both exact before receipts");
    nlohmann::ordered_json output{
        {"event", write_game_event(GameEvent{result.event}, config)},
        {"sourceBefore", write_terminal_item(*result.source_before, config)},
        {"targetBefore", write_terminal_item(*result.target_before, config)}};
    if (result.source_after)
        output["sourceAfter"] = write_terminal_item(*result.source_after, config);
    if (result.target_after)
        output["targetAfter"] = write_terminal_item(*result.target_after, config);
    return output;
}
} // namespace serakki
