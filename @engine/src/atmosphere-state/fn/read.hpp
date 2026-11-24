#pragma once

#include <optional>

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::atmosphere::state {
    struct AtmosphereTransitionState;
}

namespace serakki::atmosphere::state::skb3 {

    /*
     * Reads the source and progress of a blend inside an Atmosphere entry.
     * The caller reads its presence flag and target UID and checks the Reader
     * after the entry. A time outside u32 marks a numeric checkpoint error.
     */
    std::optional<AtmosphereTransitionState> read(serakki::skb3::Reader &reader, bool &invalid_numbers);

} // namespace serakki::atmosphere::state::skb3
