#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::presentation::hint {
    struct Hint;
}

namespace serakki::presentation::hint::skb3 {

    /*
     * Writes one selected publication hint. The tag identifies the payload
     * whose sequence and Space let the host settle visual or audio effects
     * against its observation.
     */
    void write(serakki::skb3::Writer &writer, const serakki::presentation::hint::Hint &hint);

} // namespace serakki::presentation::hint::skb3
