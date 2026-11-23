#pragma once

#include "counter/schema/catalog.hpp"
#include "flat-map/fn/find.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::counter {

/*
 * Binds a Counter UID during compilation or checkpoint admission and
 * restore. A missing definition returns kNoDef for the caller to handle.
 */
[[nodiscard]] inline neon::DefIdx find(const Catalog &catalog, uid::Uid counter_uid) noexcept {
    const auto *index = flat_map::find(catalog.by_uid, counter_uid);
    return index ? *index : neon::kNoDef;
}

}
