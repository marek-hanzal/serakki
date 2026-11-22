#include "runtime-undo/schema/entry.hpp"

#include "error/failure.hpp"

#include <cstdint>
#include <limits>
#include <string>

namespace serakki::runtime::undo {

std::uint16_t Entry::checked_index(std::uint32_t index) {
    if (index > std::numeric_limits<std::uint16_t>::max()) [[unlikely]] {
        reject_index();
    }
    return static_cast<std::uint16_t>(index);
}

void Entry::reject_index() {
    throw neon::Failure(
        neon::WireErrorCode::invalid_runtime,
        {{neon::FailureField::reason, "undo-index-out-of-range"}},
        "Counter or Interval index exceeds the undo journal capacity."
    );
}

}
