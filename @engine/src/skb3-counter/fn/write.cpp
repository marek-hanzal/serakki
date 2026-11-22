#include "skb3-counter/fn/write.hpp"

#include "counter-state/schema/counter_state.hpp"
#include "kernel/counter.hpp"
#include "protocol/skb3_writer.hpp"

namespace serakki::skb3::counter {

void write(neon::Skb3Writer &writer, serakki::counter::state::CounterState state) {
    writer.u8(state.bounds.mask);
    writer.zigzag(state.value.units);
    if (state.bounds.mask & neon::CounterBounds::kHasMin) writer.zigzag(state.bounds.min_u);
    if (state.bounds.mask & neon::CounterBounds::kHasMax) writer.zigzag(state.bounds.max_u);
}

}
