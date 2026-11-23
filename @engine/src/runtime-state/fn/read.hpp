#pragma once

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::runtime::state {
struct State;
}

namespace serakki::runtime::state::skb3 {

/*
 * Reads the positional State inside a checkpoint. Structural failures stop
 * decoding. Numeric range failures are recorded so the checkpoint reader
 * can finish checking the whole frame before reporting an invalid save.
 */
serakki::runtime::state::State read(serakki::skb3::Reader &reader, bool &invalid_numbers);

}
