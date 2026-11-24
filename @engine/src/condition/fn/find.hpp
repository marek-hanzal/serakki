#pragma once

#include "condition/schema/catalog.hpp"
#include "condition/schema/program.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/fn/find.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::condition {

    /*
     * Binds a gate during Construct. A missing UID or a Condition owned by
     * another Item returns kNoIndex so the compiler can reject the reference.
     */
    [[nodiscard]] inline definition::Index find(
        const Catalog &catalog,
        definition::Index owner_item,
        uid::Uid condition_uid
    ) noexcept {
        const auto *index = flat_map::find(catalog.by_uid, condition_uid);
        if (!index || catalog.programs[*index].owner_item != owner_item) {
            return definition::kNoIndex;
        }
        return *index;
    }

} // namespace serakki::condition
