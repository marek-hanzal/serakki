#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}
namespace serakki::board::skb3 {

/*
 * Writes the geometry, disabled cells and ordered Items of a live Board.
 * A missing Space echoes the requested identity.
 */
void layout(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &runtime, serakki::identity::Identity space);

}
