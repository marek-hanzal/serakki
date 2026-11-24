#pragma once

#include <cstdint>
#include <limits>

namespace serakki::undo {

    /* Offset in the side buffer selected by an undo operation. */
    using SnapshotIndex = std::uint32_t;
    inline constexpr SnapshotIndex kNoSnapshot = std::numeric_limits<SnapshotIndex>::max();

} // namespace serakki::undo
