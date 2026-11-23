#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::state::skb3 {

/*
 * Appends the shared SKB3 State payload directly from the live Runtime
 * for a durable checkpoint or a Studio world inspection. The Runtime
 * indexes give the order of Spaces, Items, Jobs and Atmosphere overrides.
 * Studio includes active interaction holds. Checkpoints pass false for
 * include_hold so transient pointer ownership stays out of saved state.
 */
void write(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &runtime, bool include_hold = true);

}
