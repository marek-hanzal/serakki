#pragma once

namespace neon {
class Failure;
}

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::skb3::inspection {

/*
 * Reports the result of the explicit Session inspection. A broken
 * invariant carries the same failure detail as other SKB3 diagnostics.
 */
void write(Writer &writer, const neon::Failure *failure);

}
