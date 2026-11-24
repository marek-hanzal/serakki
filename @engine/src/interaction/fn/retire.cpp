#include "interaction/fn/retire.hpp"

#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"

#include <algorithm>
#include <cstdint>
#include <optional>

namespace serakki::interaction {

    void retire(State &state, std::uint64_t interaction_id) noexcept {
        state.retired_through =
            state.retired_through ? std::max(*state.retired_through, interaction_id) : interaction_id;
        if (state.active && state.active->id == interaction_id) {
            state.active.reset();
        }
    }

} // namespace serakki::interaction
