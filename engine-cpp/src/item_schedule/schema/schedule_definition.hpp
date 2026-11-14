#pragma once

#include "outcome/schema/outcome_program.hpp"

namespace serakki {

struct IntervalDefinition {
    explicit IntervalDefinition(std::pmr::memory_resource *memory) : outcome(memory) {}
    std::expected<Symbol, ProgramDiagnostic> uid;
    std::expected<std::uint64_t, ProgramDiagnostic> interval_ms;
    // Creation reads UID/period only. Tick also admits its period/Available before
    // clock mutation; outcome.available holds that header gate independently of
    // the body, which is read only for a due, accepted pulse.
    OutcomeProgram outcome;
};

} // namespace serakki
