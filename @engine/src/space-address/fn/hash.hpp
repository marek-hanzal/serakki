#pragma once

#include "space-address/schema/key.hpp"

#include <cstddef>
#include <cstdint>

namespace serakki::space::address {

    /*
     * Mixes the owner and creating UID so probing can use the low bits to
     * choose a starting bucket for both global and inventory addresses.
     */
    [[nodiscard]] inline std::size_t hash(Key key) noexcept {
        std::uint64_t mixed = key.owner_id ^ (static_cast<std::uint64_t>(key.creating_def_uid) * 0x9e3779b97f4a7c15ULL);
        mixed ^= mixed >> 30;
        mixed *= 0xbf58476d1ce4e5b9ULL;
        mixed ^= mixed >> 27;
        mixed *= 0x94d049bb133111ebULL;
        mixed ^= mixed >> 31;
        return static_cast<std::size_t>(mixed);
    }

} // namespace serakki::space::address
