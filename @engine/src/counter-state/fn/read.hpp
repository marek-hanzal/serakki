#pragma once

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::counter::state {

    struct CounterState;

    namespace skb3 {

        /*
         * Reads the value and effective bounds of one Counter. The enclosing record
         * reads the UID. A malformed payload fails immediately. Numeric violations
         * set invalid_numbers so the checkpoint reader can finish checking the
         * frame before reporting invalid runtime state.
         */
        CounterState read(serakki::skb3::Reader &reader, bool &invalid_numbers);

    } // namespace skb3

} // namespace serakki::counter::state
