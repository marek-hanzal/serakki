#pragma once

#include "outcome/schema/outcome_program.hpp"

namespace serakki {

enum class InteractionOn : std::uint8_t { apply, receive };
struct InteractionHeader {
    Symbol uid;
    InteractionOn on;
    Selector selector;
};
struct InteractionRule {
    // Selection decodes one complete header before matching it; an earlier match
    // must never inspect a later malformed rule or the unselected branch bodies.
    std::expected<InteractionHeader, ProgramDiagnostic> header;
    std::optional<OutcomeProgram> dragged, receiver;
};

} // namespace serakki
