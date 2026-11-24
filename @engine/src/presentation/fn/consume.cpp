#include "presentation/fn/consume.hpp"

#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/navigation.hpp"
#include "presentation/schema/state.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::presentation {

    bool consume(
        State &state,
        std::uint64_t through_sequence,
        std::uint64_t revision,
        std::uint64_t reset_revision,
        std::optional<std::uint64_t> navigation_sequence
    ) {
        std::erase_if(state.facts, [&](const serakki::presentation::fact::Fact &fact) {
            return fact.sequence <= through_sequence;
        });
        if (revision == state.revision && reset_revision == state.reset_revision) {
            state.reset_pending = false;
            state.navigation_baseline = false;
        }
        if (state.navigation && navigation_sequence == state.navigation->sequence) {
            state.navigation.reset();
        }
        return state.reset_pending || state.navigation.has_value() || !state.facts.empty();
    }

} // namespace serakki::presentation
