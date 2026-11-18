#pragma once

#include <cstdint>
#include <limits>

namespace serakki {
    using DefinitionId = std::uint32_t;
    using CatalogSlot = std::uint32_t;
    inline constexpr CatalogSlot missing_catalog_slot = std::numeric_limits<CatalogSlot>::max();

    // A missing dense reference retains its authored identity and deferred fault site.
    struct CatalogReference {
        DefinitionId uid = 0;
        CatalogSlot slot = missing_catalog_slot;

        [[nodiscard]] bool found() const noexcept {
            return slot != missing_catalog_slot;
        }
    };
} // namespace serakki
