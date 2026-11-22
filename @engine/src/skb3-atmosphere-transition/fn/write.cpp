#include "skb3-atmosphere-transition/fn/write.hpp"

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "skb3-writer/fn/write.hpp"

namespace serakki::skb3::atmosphere::transition {

void write(Writer &writer, const serakki::atmosphere::state::AtmosphereTransitionState &transition) {
    writer::varint(writer, transition.from_uid);
    writer::varint(writer, transition.duration_ms);
    writer::varint(writer, transition.elapsed_ms);
}

}
