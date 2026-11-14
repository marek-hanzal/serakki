#include "outcome/service/apply_lifecycle.hpp"

#include "game_runtime/service/create_runtime_item.hpp"
#include "game_runtime/service/force_remove_item.hpp"

namespace serakki {
OutcomeStatus remove_self(RuntimeDraft &draft, const IdentityText &owner_id,
                          const GameConfig &config) {
    const auto handle = draft.state.find_item(owner_id);
    if (!handle)
        return {};
    const auto owner = draft.state.item(*handle);
    auto status = force_remove_item(draft, owner_id, std::nullopt, config);
    if (status)
        draft.facts.emplace_back(
            LifecycleSettled{owner.id, owner.item_uid, owner.location(), true, {}});
    return status;
}

std::expected<std::optional<LifecycleReplacement>, OutcomeFailure>
replace_self(RuntimeDraft &draft, const IdentityText &owner_id, Symbol item_uid,
             const GameConfig &config, RuntimeIdentity &identity) {
    const auto handle = draft.state.find_item(owner_id);
    if (!handle)
        return std::optional<LifecycleReplacement>{};
    const auto owner = draft.state.item(*handle);
    if (auto available = check_available(owner); !available)
        return std::unexpected{std::move(available.error())};
    auto source = capture_item(owner, draft.state, draft.memory());
    auto candidate = draft.fork();
    auto replacement = create_runtime_item(candidate, item_uid, owner.location(), config, identity);
    const auto successor_id = replacement.id;
    auto status = force_remove_item(candidate, owner_id, std::move(replacement), config);
    if (!status)
        return std::unexpected{std::move(status.error())};
    candidate.facts.emplace_back(
        LifecycleSettled{owner.id, owner.item_uid, owner.location(), true, successor_id});
    draft.adopt(std::move(candidate));
    return std::optional{LifecycleReplacement{std::move(source), successor_id}};
}
} // namespace serakki
