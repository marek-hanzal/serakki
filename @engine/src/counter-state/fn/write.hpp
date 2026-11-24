#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::counter::state {

    struct CounterState;

    namespace skb3 {

        /*
         * Appends the CounterState shared by checkpoints, Detail and Counter
         * events. The mask says which limits are present. The value and each
         * present limit are signed ZigZag integers. The containing record owns
         * the Counter UID, which can identify more than one state in an event.
         */
        void write(serakki::skb3::Writer &writer, CounterState state);

    } // namespace skb3

} // namespace serakki::counter::state
