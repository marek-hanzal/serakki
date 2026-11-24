#pragma once

#include "board-observation/schema/board.hpp"

#include <optional>

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::board::observation::skb3 {

    /*
     * Admits the complete publication input. An observation is optional and
     * carries only the identities and materials needed for incremental hints.
     */
    std::optional<serakki::board::observation::Board> read(serakki::skb3::Reader &reader);

} // namespace serakki::board::observation::skb3
