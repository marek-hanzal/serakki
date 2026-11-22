#pragma once

#include "board-observation/schema/board.hpp"

#include <optional>

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::skb3::board::observation {

/*
 * Admits the complete publication input. An observation is optional and
 * carries only the identities and materials needed for incremental hints.
 */
std::optional<serakki::board::observation::Board> read(Reader &reader);

}
