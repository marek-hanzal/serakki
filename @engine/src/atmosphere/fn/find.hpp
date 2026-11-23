#pragma once

#include "atmosphere/schema/catalog.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::atmosphere {

/*
 * Resolves an authored or saved Atmosphere UID to its compiled index.
 * A missing definition returns kNoDef for the caller to handle.
 */
[[nodiscard]] inline neon::DefIdx find(const Catalog &catalog, uid::Uid atmosphere_uid) noexcept {
    const auto *index = catalog.by_uid.find(atmosphere_uid);
    return index ? *index : neon::kNoDef;
}

}
