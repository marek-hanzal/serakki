#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::presentation::hint {
struct Hint;
}

namespace serakki::skb3::hint {

/*
 * Writes one selected publication hint. The tag identifies the payload
 * whose sequence and Space let the host settle visual or audio effects
 * against its observation.
 */
void write(Writer &writer, const serakki::presentation::hint::Hint &hint);

}
