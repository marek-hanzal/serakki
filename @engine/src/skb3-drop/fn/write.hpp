#pragma once

#include "movement/movement.hpp"

namespace neon {
class Skb3Writer;
}

namespace serakki::skb3::drop {

/*
 * Appends the result payload shared by interaction.drop and
 * ui.interaction.execute. The DropKind byte selects the fields the host
 * uses to settle a move, swap, interaction, ignored or rejected drop.
 */
void write(neon::Skb3Writer &writer, const neon::DropResult &result);

}
