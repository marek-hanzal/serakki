#pragma once

namespace neon {
class Failure;
class Skb3Writer;
}

namespace serakki::skb3::failure {

/*
 * Appends the SKB3 Failure body from the engine's error code and payload.
 * The caller supplies the framing for a command reply, an inspection
 * response or a standalone failure from a host.
 */
void write(neon::Skb3Writer &writer, const neon::Failure &failure);

}
