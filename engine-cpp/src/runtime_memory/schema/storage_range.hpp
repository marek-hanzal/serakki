#pragma once

#include <cstdint>

namespace serakki {

// A version-local slice in canonical receipt storage, never a raw memory address.
struct StorageRange {
    std::uint32_t begin = 0;
    std::uint32_t count = 0;
    friend bool operator==(StorageRange, StorageRange) = default;
};

} // namespace serakki
