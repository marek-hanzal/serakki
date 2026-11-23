#include "presentation/fn/reset.hpp"

#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/state.hpp"

#include <string>
#include <vector>

namespace serakki::presentation {

void reset(State &state) {
    if (state.reset_revision == neon::kMaxSafeInt)
        throw neon::Failure(neon::WireErrorCode::invalid_runtime, "Presentation reset counter exhausted.");
    ++state.reset_revision;
    state.reset_pending = true;
    state.navigation_baseline = true;
    state.facts.clear();
}

}
