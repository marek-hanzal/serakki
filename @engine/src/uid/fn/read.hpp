#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::uid {

    /* Reads a required positive UID from an authored integer. */
    [[nodiscard]] Uid read(skb3::value::Value authored);

    /* Reads an optional UID position from Construct, using zero for absence. */
    [[nodiscard]] Uid read_optional(skb3::value::Value value, bool null_ok = false);

} // namespace serakki::uid
