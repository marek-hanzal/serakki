#pragma once

#include "drop/schema/result.hpp"

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::skb3::drop {

/*
 * Appends the result payload shared by interaction.drop and
 * ui.interaction.execute. The kind byte selects the fields the host
 * uses to settle a move, swap, interaction, ignored or rejected drop.
 */
void write(Writer &writer, const serakki::drop::Result &result);

}
