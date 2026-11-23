#pragma once

#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "space/schema/catalog.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space {

/*
 * Resolves an authored or saved Space UID to its compiled definition index.
 * Returns kNoDef when the UID has no definition in this project.
 */
[[nodiscard]] inline neon::DefIdx find(const Catalog &catalog, uid::Uid space_uid) noexcept {
    const auto *index = catalog.by_uid.find(space_uid);
    return index ? *index : neon::kNoDef;
}

}
