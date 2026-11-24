#pragma once

#include <cstdint>
#include <limits>

namespace serakki::definition {

    /*
     * Dense position in a compiled catalog. The catalog that supplies the
     * index determines which definition table the caller can access with it.
     */
    using Index = std::uint32_t;

    /*
     * Catalog lookup returns this when a UID has no entry. No definition can
     * occupy the reserved index, so callers can check it before indexing.
     */
    inline constexpr Index kNoIndex = std::numeric_limits<Index>::max();

} // namespace serakki::definition
