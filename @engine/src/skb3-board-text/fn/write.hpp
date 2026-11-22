#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}
namespace serakki::skb3::board::text {

/*
 * Writes Studio's Board text input for one runtime Space. A missing Space
 * echoes the requested identity. A live Space supplies geometry, disabled
 * cells and its ordered Items for the host's text renderer.
 */
void write(Writer &writer, const serakki::runtime::Runtime &world, serakki::identity::Identity space_id);

}
