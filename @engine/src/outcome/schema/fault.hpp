#pragma once

#include <string>

namespace serakki::outcome {

/*
 * A malformed authored operand that belongs to a branch or effect which
 * may never be selected. Selection reports it if it reaches the operand.
 */
struct Fault {
    /* Diagnostic for the command that attempts to use the operand. */
    std::string message;
};

}
