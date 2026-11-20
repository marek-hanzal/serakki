#pragma once

#include <optional>

namespace serakki::inline next {
    // A value the TypeScript side always carries, as `null` when absent;
    // `std::optional` members are omitted keys instead.
    template <class T> struct Nullable {
        std::optional<T> value;

        friend bool operator==(const Nullable &, const Nullable &) = default;
    };
} // namespace serakki::inline next
