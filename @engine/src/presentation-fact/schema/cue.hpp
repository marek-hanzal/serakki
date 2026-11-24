#pragma once

#include <cstdint>

namespace serakki::presentation::fact {

    enum class Sound : std::uint8_t;

    /*
     * A sound accumulated while preparing one command's presentation. Matching
     * sounds combine before the command's audio budget is applied.
     */
    struct Cue {
        /* Sound used to group this cue with subsequent occurrences. */
        Sound sound;

        /* Combined strength, in quarter units. */
        std::uint8_t strength_quarters;

        /* Ranking used when more distinct sounds are eligible than fit. */
        unsigned priority;
    };

} // namespace serakki::presentation::fact
