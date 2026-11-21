#pragma once

#include "error/failure.hpp"

#include <string>

namespace serakki::checkpoint {

/**
 * Reports the shared invalid-runtime diagnostic for malformed checkpoint data.
 */
[[noreturn]] inline void malformed_checkpoint() {
    throw neon::Failure(neon::WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
}

}
