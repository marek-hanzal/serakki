#pragma once

#include <cstdint>

namespace serakki::skb3::value {

    struct Value;

    /*
     * Admits an integer from the authored SKB3 tree for a field that cannot
     * be negative. Consumers check the field's own bounds before narrowing.
     */
    [[nodiscard]] std::uint64_t unsigned_integer(Value authored);

} // namespace serakki::skb3::value
