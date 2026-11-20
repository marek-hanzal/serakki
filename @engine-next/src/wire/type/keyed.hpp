#pragma once

#include <utility>
#include <vector>

namespace serakki::inline next {
    // A collection the TypeScript side reads as an object keyed by a numeric
    // identity or UID (`{ "17": value }`); entries keep their encoded order.
    template <class Key, class Value> struct Keyed {
        std::vector<std::pair<Key, Value>> entries;

        friend bool operator==(const Keyed &, const Keyed &) = default;
    };
} // namespace serakki::inline next
