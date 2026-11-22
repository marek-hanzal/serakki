#include "skb3-counter/fn/write.hpp"

#include "counter-state/schema/counter_state.hpp"
#include "kernel/counter.hpp"
#include "skb3-writer/fn/write.hpp"

namespace serakki::skb3::counter {

void write(Writer &writer, serakki::counter::state::CounterState state) {
    writer::u8(writer, state.bounds.mask);
    writer::zigzag(writer, state.value.units);
    if (state.bounds.mask & neon::CounterBounds::kHasMin) writer::zigzag(writer, state.bounds.min_u);
    if (state.bounds.mask & neon::CounterBounds::kHasMax) writer::zigzag(writer, state.bounds.max_u);
}

}
