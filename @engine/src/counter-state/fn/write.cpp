#include "counter-state/fn/write.hpp"

#include "counter-state/schema/counter_state.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "skb3-writer/fn/write.hpp"

namespace serakki::counter::state::skb3 {

    void write(serakki::skb3::Writer &writer, CounterState state) {
        namespace bytes = serakki::skb3::writer;
        bytes::u8(writer, state.bounds.mask);
        bytes::zigzag(writer, state.value.units);
        if (state.bounds.mask & kHasMin) {
            bytes::zigzag(writer, state.bounds.minimum);
        }
        if (state.bounds.mask & kHasMax) {
            bytes::zigzag(writer, state.bounds.maximum);
        }
    }

} // namespace serakki::counter::state::skb3
