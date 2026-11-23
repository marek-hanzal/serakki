#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}
namespace serakki::skb3::board::layout {

/*
 * Writes the geometry, disabled cells and ordered Items of a live Board.
 * A missing Space echoes the requested identity.
 */
void write(Writer &writer, const serakki::runtime::Runtime &runtime, serakki::identity::Identity space);

}
