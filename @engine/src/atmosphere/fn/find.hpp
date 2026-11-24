#pragma once

#include "atmosphere/schema/catalog.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/fn/find.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::atmosphere {

    /*
     * Resolves an authored or saved Atmosphere UID to its compiled index.
     * A missing definition returns kNoIndex for the caller to handle.
     */
    [[nodiscard]] inline definition::Index find(const Catalog &catalog, uid::Uid atmosphere_uid) noexcept {
        const auto *index = flat_map::find(catalog.by_uid, atmosphere_uid);
        return index ? *index : definition::kNoIndex;
    }

} // namespace serakki::atmosphere
