#pragma once

#include "condition/fn/find.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"

#include <string>
#include <string_view>

namespace serakki::condition {
    struct Catalog;
}

namespace serakki::outcome {

    /*
     * Binds an optional Outcome gate on the Item that authored it. Contacts
     * use the rule owner's Conditions for both participants.
     */
    [[nodiscard]] inline definition::Index available(
        skb3::value::Value authored,
        definition::Index owner_item,
        const condition::Catalog &conditions
    ) {
        const auto uid = uid::read(authored, "available");
        if (uid == 0) {
            return definition::kNoIndex;
        }
        const auto index = condition::find(conditions, owner_item, uid);
        if (index == definition::kNoIndex) {
            throw error::make(
                error::WireErrorCode::invalid_message,
                "Outcome gate must reference a Condition of its Item."
            );
        }
        return index;
    }

} // namespace serakki::outcome
