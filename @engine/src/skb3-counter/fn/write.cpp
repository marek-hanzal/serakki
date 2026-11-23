#include "skb3-counter/fn/write.hpp"

#include "counter-state/schema/counter_state.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "skb3-writer/fn/write.hpp"

namespace serakki::skb3::counter {

void write(Writer &writer, serakki::counter::state::CounterState state) {
    writer::u8(writer, state.bounds.mask);
    writer::zigzag(writer, state.value.units);
    if (state.bounds.mask & serakki::counter::kHasMin) writer::zigzag(writer, state.bounds.minimum);
    if (state.bounds.mask & serakki::counter::kHasMax) writer::zigzag(writer, state.bounds.maximum);
}

}
