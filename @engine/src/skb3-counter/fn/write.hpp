#pragma once

namespace neon {
class Skb3Writer;
}

namespace serakki::counter::state {
struct CounterState;
}

namespace serakki::skb3::counter {

/*
 * Appends the CounterState shared by checkpoints, Detail and Counter
 * events. The mask says which limits are present. The value and each
 * present limit are signed ZigZag integers. The containing record owns
 * the Counter UID, which can identify more than one state in an event.
 */
void write(neon::Skb3Writer &writer, serakki::counter::state::CounterState state);

}
