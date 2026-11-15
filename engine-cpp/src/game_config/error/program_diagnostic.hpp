#pragma once

namespace serakki {

// A malformed authored operand, decoded once but raised only when its operation
// reads it. The runtime maps this closed failure type to InvalidRuntime.
struct ProgramDiagnostic {
    const char *message = "Invalid functional program.";
};

} // namespace serakki
