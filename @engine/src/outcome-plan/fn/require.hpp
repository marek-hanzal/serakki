#pragma once

#include "board-location/schema/location.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"

#include <optional>
#include <string>

namespace serakki::outcome::plan {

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
    [[nodiscard]] inline const serakki::board::location::Location &require_origin(
        const std::optional<serakki::board::location::Location> &origin
    ) {
        if (!origin) {
            throw error::make(
                serakki::error::WireErrorCode::outcome_context,
                {{serakki::error::FailureField::reason, "missing-origin"}},
                "Outcome origin context is missing."
            );
        }
        return *origin;
    }

} // namespace serakki::outcome::plan
