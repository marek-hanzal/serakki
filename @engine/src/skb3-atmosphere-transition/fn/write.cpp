#include "skb3-atmosphere-transition/fn/write.hpp"
#include "skb3/service/writer.hpp"

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"

namespace serakki::skb3::atmosphere::transition {

void write(Writer &writer, const serakki::atmosphere::state::AtmosphereTransitionState &transition) {
    writer.varint(transition.from_uid);
    writer.varint(transition.duration_ms);
    writer.varint(transition.elapsed_ms);
}

}
