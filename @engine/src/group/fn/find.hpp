#pragma once

#include "definition/schema/index.hpp"
#include "group/schema/catalog.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <vector>

namespace serakki::group {

    /*
     * Binds an authored Group UID to its membership bit during Construct.
     * The catalog fits in one mask, so the lookup walks its bounded UID list.
     * A missing UID returns kNoIndex.
     */
    [[nodiscard]] inline definition::Index find(const Catalog &catalog, uid::Uid group_uid) noexcept {
        const auto match = std::ranges::find(catalog.uids, group_uid);
        return match == catalog.uids.end() ? definition::kNoIndex
                                           : static_cast<definition::Index>(match - catalog.uids.begin());
    }

} // namespace serakki::group
