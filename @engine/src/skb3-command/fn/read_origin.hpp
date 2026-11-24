#pragma once

#include "skb3-command/schema/origin.hpp"

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::skb3::command {

    /*
     * Reads the origin and consumes its epoch or watch stamp when present.
     * The command decides which origins are admitted after wire validation.
     */
    Origin read_origin(Reader &reader) noexcept;

} // namespace serakki::skb3::command
