#include "interval/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "config/schema/builder.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "outcome/fn/compile.hpp"
#include "outcome/schema/authored.hpp"
#include "outcome/schema/source.hpp"
#include "simulation/constant/step_ms.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"

#include <algorithm>
#include <array>
#include <cstdint>
#include <functional>
#include <limits>
#include <string>
#include <vector>

namespace serakki::interval {

    namespace value = skb3::value;

    using serakki::config::Builder;
    using serakki::error::WireErrorCode;

    Definitions compile(
        skb3::value::Value authored,
        definition::Index owner_item,
        outcome::Catalog &outcomes,
        Builder &builder
    ) {
        if (!value::is_array(authored) || value::size(authored) == 0) {
            throw error::make(WireErrorCode::invalid_message, "item.interval must be a nonempty array.");
        }

        /* All zero-based deadline slots must fit in the undo payload. */
        constexpr std::uint32_t max_intervals = std::uint32_t{std::numeric_limits<std::uint16_t>::max()} + 1;
        const auto count = value::size(authored);
        if (count > max_intervals) {
            throw error::make(
                WireErrorCode::invalid_message,
                "Item has more Interval definitions than the undo journal can address."
            );
        }

        Definitions definitions;
        definitions.authored.reserve(count);
        definitions.by_uid.reserve(count);
        for (const auto interval : authored) {
            const auto [uid_value, period_value, kind, gate, weight, sequence, rolls, sets] = value::tuple<8>(interval);
            const auto uid = uid::read(uid_value);
            config::claim(builder, uid);
            const auto period = value::unsigned_integer(period_value);
            if (period < simulation::kStepMs) {
                throw error::make(
                    WireErrorCode::invalid_message,
                    "Interval period is shorter than one simulation step."
                );
            }
            const outcome::Authored plan{kind, gate, weight, sequence, rolls, sets};
            const auto outcome =
                outcome::compile(plan, outcome::Source::interval, owner_item, outcomes, builder.config);
            definitions.by_uid.push_back(static_cast<std::uint32_t>(definitions.authored.size()));
            definitions.authored.push_back({.uid = uid, .period_ms = period, .outcome = outcome});
        }
        std::ranges::sort(definitions.by_uid, {}, [&](std::uint32_t index) {
            return definitions.authored[index].uid;
        });
        for (std::uint32_t slot = 0; slot < definitions.by_uid.size(); ++slot) {
            definitions.authored[definitions.by_uid[slot]].deadline_slot = static_cast<std::uint16_t>(slot);
        }
        return definitions;
    }

} // namespace serakki::interval
