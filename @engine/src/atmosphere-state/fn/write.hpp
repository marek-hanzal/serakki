#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::atmosphere::state {
    struct AtmosphereTransitionState;
}

namespace serakki::atmosphere::state::skb3 {

    /*
     * Appends the source Atmosphere UID, total duration and elapsed game
     * milliseconds as varints. A checkpoint uses them to resume the blend at
     * the saved position. A Board reply uses them to place the blend front.
     * The containing record writes the presence flag and target Atmosphere UID.
     */
    void write(serakki::skb3::Writer &writer, const serakki::atmosphere::state::AtmosphereTransitionState &transition);

} // namespace serakki::atmosphere::state::skb3
