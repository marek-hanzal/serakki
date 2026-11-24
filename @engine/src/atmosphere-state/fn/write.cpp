#include "atmosphere-state/fn/write.hpp"

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "skb3-writer/fn/write.hpp"

namespace serakki::atmosphere::state::skb3 {

    namespace wire = serakki::skb3;

    void write(serakki::skb3::Writer &writer, const serakki::atmosphere::state::AtmosphereTransitionState &transition) {
        wire::writer::varint(writer, transition.from_uid);
        wire::writer::varint(writer, transition.duration_ms);
        wire::writer::varint(writer, transition.elapsed_ms);
    }

} // namespace serakki::atmosphere::state::skb3
