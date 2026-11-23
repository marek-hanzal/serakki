#pragma once

#include "outcome/schema/fault.hpp"

#include <expected> // IWYU pragma: export

namespace serakki::outcome {

/* A compiled operand or the fault to report when selection needs it. */
template <typename T>
using Compiled = std::expected<T, Fault>;

}
