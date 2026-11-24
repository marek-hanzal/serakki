#pragma once

#include <cstddef>
#include <cstdint>

namespace serakki::flat_map::detail {

    /*
     * Mixes sequential numeric identities before taking the low bits for a
     * bucket. Every probe and table rebuild uses the same starting bucket.
     */
    template <typename Key> [[nodiscard]] std::size_t hash(Key key) noexcept {
        std::uint64_t mixed = static_cast<std::uint64_t>(key);
        mixed ^= mixed >> 30;
        mixed *= 0xbf58476d1ce4e5b9ULL;
        mixed ^= mixed >> 27;
        mixed *= 0x94d049bb133111ebULL;
        mixed ^= mixed >> 31;
        return static_cast<std::size_t>(mixed);
    }

} // namespace serakki::flat_map::detail
