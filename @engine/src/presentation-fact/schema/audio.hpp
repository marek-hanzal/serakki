#pragma once

#include "presentation-fact/schema/sound.hpp"

#include <cstdint>

namespace serakki::presentation::fact {

    /*
     * One cue accumulated for a command and carried to the Board observation.
     */
    struct Audio {
        static constexpr std::uint8_t kBaseStrengthQuarters = 4;

        /* Cue the host can play for the affected Space. */
        Sound sound = Sound::job_started;

        /* Strength in quarter units, with four quarters for one base cue. */
        std::uint8_t strength_quarters = kBaseStrengthQuarters;
    };

} // namespace serakki::presentation::fact
