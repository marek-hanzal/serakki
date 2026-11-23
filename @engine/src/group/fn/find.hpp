#pragma once

#include "group/schema/catalog.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <vector>

namespace serakki::group {

/*
 * Binds an authored Group UID to its membership bit during Construct.
 * The catalog fits in one mask, so the lookup walks its bounded UID list.
 * A missing UID returns kNoDef.
 */
[[nodiscard]] inline neon::DefIdx find(const Catalog &catalog, uid::Uid group_uid) noexcept {
    const auto match = std::ranges::find(catalog.uids, group_uid);
    return match == catalog.uids.end() ? neon::kNoDef : static_cast<neon::DefIdx>(match - catalog.uids.begin());
}

}
