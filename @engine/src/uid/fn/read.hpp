#pragma once

#include "uid/schema/uid.hpp"

#include <string_view>

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::uid {

    /* Reads a required positive UID from an authored integer. */
    [[nodiscard]] Uid read(skb3::value::Value authored);

    /* Catalogs keyed by UID use canonical decimal keys without leading zeroes. */
    [[nodiscard]] Uid read(std::string_view key);

    /*
     * Reads an optional UID field. An absent field returns zero. Explicit null
     * is also absence only for fields whose authored contract permits it.
     */
    [[nodiscard]] Uid read(skb3::value::Value object, std::string_view field, bool null_ok = false);

} // namespace serakki::uid
