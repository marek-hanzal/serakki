#pragma once

#include <cstdint>

namespace serakki::outcome {

    /*
     * The caller that supplies an Outcome's live context. In a contact the
     * dragged and receiver branches have different subjects, while the rule
     * owner supplies authored Conditions for both.
     */
    enum class Source : std::uint8_t { production, interval, dragged, receiver };

} // namespace serakki::outcome
