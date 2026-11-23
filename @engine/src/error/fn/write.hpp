#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace neon {
class Failure;
}

namespace serakki::error::skb3 {

/*
 * Appends the SKB3 Failure body from the engine's error code and payload.
 * The caller supplies the framing for a command reply, an inspection
 * response or a standalone failure from a host.
 */
void write(serakki::skb3::Writer &writer, const neon::Failure &failure);

}
