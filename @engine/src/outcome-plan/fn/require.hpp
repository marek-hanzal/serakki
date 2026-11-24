#pragma once

#include "board-location/schema/location.hpp"
#include "outcome/schema/compiled.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/wire_error_code.hpp"
#include "error/schema/failure_ref.hpp"
#include "identity/schema/identity.hpp"

#include <optional>
#include <string>

namespace serakki::outcome::plan {

/*
 * A deferred operand becomes a command failure only if selection reaches
 * it. Earlier gates and draws can leave the operand unread.
 */
template <typename T>
[[nodiscard]] const T &require(const Compiled<T> &operand) {
    if (!operand) throw error::make(serakki::error::WireErrorCode::invalid_runtime, operand.error().message);
    return *operand;
}

/* Requires the captured subject before selecting a Self effect. */
inline void require_self(serakki::identity::Identity self_id) {
    if (self_id == 0) {
        throw error::make(
            serakki::error::WireErrorCode::outcome_context,
            {{serakki::error::FailureField::reason, "missing-self"}},
            "Outcome Self context is missing."
        );
    }
}

/* Requires the pinned location for effects that address the origin Board. */
[[nodiscard]] inline const serakki::board::location::Location &
require_origin(const std::optional<serakki::board::location::Location> &origin) {
    if (!origin) {
        throw error::make(
            serakki::error::WireErrorCode::outcome_context,
            {{serakki::error::FailureField::reason, "missing-origin"}},
            "Outcome origin context is missing."
        );
    }
    return *origin;
}

}
