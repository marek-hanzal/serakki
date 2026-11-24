#pragma once

#include <cstdint>

namespace serakki::presentation::fact {

    /*
     * Cue selected by an audio hint. The ordinal identifies the sound on SKB3.
     */
    enum class Sound : std::uint8_t {
        job_started,
        job_completed,
        job_aborted,
        item_consumed,
        item_interacted,
        item_spawned,
        item_placed,
        item_moved,
        item_swapped,
        item_disappeared,
        space_changed,
    };

} // namespace serakki::presentation::fact
