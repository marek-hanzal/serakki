#pragma once

#include "skb3-origin/schema/kind.hpp"

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::skb3::origin {

/*
 * Reads the origin and consumes its epoch or watch stamp when present.
 * The command decides which origins are admitted after wire validation.
 */
Kind read(Reader &reader) noexcept;

}
