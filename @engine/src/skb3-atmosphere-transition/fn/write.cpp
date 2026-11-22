#include "skb3-atmosphere-transition/fn/write.hpp"

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "protocol/skb3_writer.hpp"

namespace serakki::skb3::atmosphere::transition {

void write(neon::Skb3Writer &writer, const serakki::atmosphere::state::AtmosphereTransitionState &transition) {
    writer.varint(transition.from_uid);
    writer.varint(transition.duration_ms);
    writer.varint(transition.elapsed_ms);
}

}
