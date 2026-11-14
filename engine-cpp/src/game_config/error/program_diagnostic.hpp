#pragma once

#include "engine_symbol/schema/symbol.hpp"

namespace serakki {

// A malformed authored operand, decoded once but raised only when its operation
// reads it. The runtime maps this closed failure type to InvalidRuntime.
struct ProgramDiagnostic {
    Symbol message;
};

} // namespace serakki
