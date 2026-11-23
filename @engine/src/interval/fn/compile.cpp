#include "interval/fn/compile.hpp"

#include "config/config_builder.hpp"
#include "outcome/fn/compile.hpp"
#include "error/failure.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"

#include <algorithm>
#include <cstdint>
#include <limits>
#include <string>
#include <vector>
#include <functional>
#include <string_view>

namespace serakki::interval {

using neon::ConfigBuilder;
using neon::Failure;
using neon::WireErrorCode;

Definitions compile(
    skb3::value::Value authored, neon::DefIdx owner_item, outcome::Catalog &outcomes, ConfigBuilder &builder
) {
    if (!authored.is_array() || authored.size() == 0)
        throw Failure(WireErrorCode::invalid_message, "item.interval must be a nonempty array.");

    /* All zero-based receipt slots must fit in the undo payload. */
    constexpr std::uint32_t max_intervals = std::uint32_t{std::numeric_limits<std::uint16_t>::max()} + 1;
    const auto count = authored.size();
    if (count > max_intervals)
        throw Failure(WireErrorCode::invalid_message, "Item has more Interval definitions than the undo journal can address.");

    Definitions definitions;
    definitions.authored.reserve(count);
    definitions.by_uid.reserve(count);
    for (const auto interval : authored) {
        const auto uid = ConfigBuilder::read_uid(interval.at("uid"));
        builder.own_uid(uid);
        const auto period = ConfigBuilder::read_u64(interval.at("intervalMs"));
        if (period < neon::kStepMs)
            throw Failure(WireErrorCode::invalid_message, "Interval period is shorter than one simulation step.");
        const auto outcome = outcome::compile(interval, outcome::Source::interval, owner_item, outcomes, builder);
        definitions.by_uid.push_back(static_cast<std::uint32_t>(definitions.authored.size()));
        definitions.authored.push_back({.uid = uid, .period_ms = period, .outcome = outcome});
    }
    std::ranges::sort(definitions.by_uid, {}, [&](std::uint32_t index) { return definitions.authored[index].uid; });
    for (std::uint32_t slot = 0; slot < definitions.by_uid.size(); ++slot)
        definitions.authored[definitions.by_uid[slot]].receipt_slot = static_cast<std::uint16_t>(slot);
    return definitions;
}

}
