#include "space/service/resolve_space_instance.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "runtime_identity/service/issue_identity.hpp"
#include "runtime_record/fn/record_order.hpp"
#include "space/service/instance_id.hpp"

namespace serakki {
std::expected<std::optional<ResolvedSpace>, OutcomeFailure>
resolve_space_instance(RuntimeDraft &draft, Symbol space_uid, const IdentityText &owner_id,
                       const GameConfig &config, RuntimeIdentity &identity) {
    if (!config.space(space_uid) ||
        (owner_id.present() && config.symbols().text(space_uid) == "__proto__")) {
        return std::unexpected{
            OutcomeFailure{SpaceNotFoundFailure{{}, space_uid}, "Space definition is missing."}};
    }
    const auto owner_handle = owner_id.present() ? draft.state.find_item(owner_id) : std::nullopt;
    if (owner_id.present() && !owner_handle)
        return std::optional<ResolvedSpace>{};
    const std::optional<RuntimeItem> owner =
        owner_handle ? std::optional{draft.state.item(*owner_handle)} : std::nullopt;
    const auto space = make_instance_id(space_uid, owner_id, config, draft.memory());
    ResolvedSpace result(draft.memory().get());
    for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
        if (draft.state.spaces.at(index).id == space) {
            result.space = draft.state.spaces.at(index).id;
            return std::optional{std::move(result)};
        }
    }
    if (owner) {
        if (auto available = check_available(*owner); !available)
            return std::unexpected{std::move(available.error())};
    }
    // Initialization can destroy a subtree, including aliased intermediate
    // identities. Captured owner ranges belong to this precise predecessor.
    const auto owner_state = draft.state;
    auto reset = reset_space(draft, space, space_uid, owner_id, config, identity);
    if (!reset)
        return std::unexpected{std::move(reset.error())};
    result.space = space;
    result.facts = std::move(*reset);
    if (owner) {
        auto updated = *owner;
        std::pmr::vector<InventoryBinding> bindings(draft.memory().get());
        if (owner->has_inventories()) {
            for (std::size_t offset = 0; offset < owner->inventories.count; ++offset) {
                bindings.push_back(owner_state.inventories.at(
                    static_cast<std::size_t>(owner->inventories.begin) + offset));
            }
        }
        const auto found =
            std::ranges::find(bindings, space_uid, &InventoryBinding::creating_space_uid);
        if (found == bindings.end()) {
            const auto position = record_insertion_position(
                bindings.begin(), bindings.end(), config.symbols().text(space_uid),
                [&](const auto &entry) { return config.symbols().text(entry.creating_space_uid); });
            bindings.insert(position, InventoryBinding{space_uid, space});
        } else
            found->instance = space;
        updated.flags |= RuntimeItem::inventories_present;
        updated.revision =
            IdentityText::prefixed("revision:", issue_identity(identity), draft.memory());
        if (const auto live = draft.state.find_item(owner->id)) {
            const auto previous = draft.state.item(*live);
            if (live != owner_handle) {
                std::pmr::vector<CounterReceipt> counters(draft.memory().get());
                std::pmr::vector<ScheduleReceipt> schedules(draft.memory().get());
                for (std::size_t offset = 0; offset < owner->counters.count; ++offset)
                    counters.push_back(owner_state.counters.at(
                        static_cast<std::size_t>(owner->counters.begin) + offset));
                for (std::size_t offset = 0; offset < owner->schedule.count; ++offset)
                    schedules.push_back(owner_state.schedules.at(
                        static_cast<std::size_t>(owner->schedule.begin) + offset));
                updated.counters = draft.state.counters.allocate(counters);
                updated.schedule = draft.state.schedules.allocate(schedules);
            }
            updated.inventories = draft.state.inventories.allocate(bindings);
            updated.generation = live->generation;
            write_item(draft, *live, updated);
            if (previous.counters != updated.counters)
                draft.state.counters.release(previous.counters);
            if (previous.inventories != updated.inventories)
                draft.state.inventories.release(previous.inventories);
            if (previous.schedule != updated.schedule)
                draft.state.schedules.release(previous.schedule);
            // The bound first payload now owns every range passed to the alias
            // writer; additional occurrences receive independent range storage.
            write_item_aliases(draft, std::move(updated));
        }
    }
    return std::optional{std::move(result)};
}
} // namespace serakki
