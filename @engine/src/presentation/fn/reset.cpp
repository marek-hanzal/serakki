#include "presentation/fn/reset.hpp"

#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "integer/constant/max_safe.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/state.hpp"

#include <string>
#include <vector>

namespace serakki::presentation {

    void reset(State &state) {
        if (state.reset_revision == integer::kMaxSafe) {
            throw error::make(serakki::error::WireErrorCode::invalid_runtime, "Presentation reset counter exhausted.");
        }
        ++state.reset_revision;
        state.reset_pending = true;
        state.navigation_baseline = true;
        state.facts.clear();
    }

} // namespace serakki::presentation
