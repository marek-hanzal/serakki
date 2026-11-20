#pragma once

#include <cstdint>

namespace serakki::inline next {
    // A runtime identity issued by the session's single monotonic cursor: Items,
    // revisions, holds, Jobs and Space instances share it, so identity order is
    // issuance order across kinds. Zero means none. Values stay within 2^53 - 1.
    using Identity = std::uint64_t;
    // An authored definition UID; zero is reserved.
    using Uid = std::uint32_t;
} // namespace serakki::inline next
