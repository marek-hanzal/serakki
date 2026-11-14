#include "counter/service/apply_change.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "runtime_identity/service/issue_identity.hpp"

#include <algorithm>

namespace serakki {
OutcomeStatus apply_counter_change(RuntimeDraft &draft, ItemHandle handle, Symbol counter_uid,
                                   CounterNumber delta, const GameConfig &config,
                                   RuntimeIdentity &identity) {
    auto item = draft.state.item(handle);
    if (auto available = check_available(item); !available)
        return available;
    if (!config.has_counter(counter_uid)) {
        throw EngineError::domain(DomainTag::counter_missing,
                                  {{"itemId", item.id.text()},
                                   {"counterUid", config.symbols().text(counter_uid)},
                                   {"reason", "missing-counter"}},
                                  "Counter identity is missing from the project catalog.");
    }
    if (!item.has_counters())
        return {};
    for (std::size_t offset = 0; offset < item.counters.count; ++offset) {
        const auto index = static_cast<std::size_t>(item.counters.begin) + offset;
        auto receipt = draft.state.counters.at(index);
        if (receipt.uid != counter_uid)
            continue;
        const auto previous = receipt.state;
        const auto sum =
            static_cast<std::int64_t>(previous.value.hundredths()) + delta.hundredths();
        const auto value = std::clamp(
            sum,
            previous.min ? static_cast<std::int64_t>(previous.min->hundredths()) : -100'000'000LL,
            previous.max ? static_cast<std::int64_t>(previous.max->hundredths()) : 100'000'000LL);
        if (value == previous.value.hundredths())
            return {};
        auto admitted = CounterNumber::from_hundredths(value);
        if (!admitted)
            throw std::logic_error("Clamped Counter change exceeded canonical bounds");
        receipt.state.value = *admitted;
        item.revision =
            IdentityText::prefixed("revision:", issue_identity(identity), draft.memory());
        draft.state.counters.set(index, receipt);
        write_item(draft, handle, item);
        draft.facts.emplace_back(GameEvent{
            CounterChanged{item.id, item.item_uid, counter_uid, previous, receipt.state}});
        return {};
    }
    return {};
}
} // namespace serakki
