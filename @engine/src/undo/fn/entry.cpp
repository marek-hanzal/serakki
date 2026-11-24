#include "undo/schema/entry.hpp"

#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/wire_error_code.hpp"
#include "error/schema/failure_ref.hpp"

#include <cstdint>
#include <limits>
#include <string>

namespace serakki::undo {

std::uint16_t Entry::checked_index(std::uint32_t index) {
    if (index > std::numeric_limits<std::uint16_t>::max()) [[unlikely]] {
        reject_index();
    }
    return static_cast<std::uint16_t>(index);
}

void Entry::reject_index() {
    throw error::make(
        serakki::error::WireErrorCode::invalid_runtime,
        {{serakki::error::FailureField::reason, "undo-index-out-of-range"}},
        "Counter or Interval index exceeds the undo journal capacity."
    );
}

}
