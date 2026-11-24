#include "interaction/fn/drop.hpp"

#include "board-location/schema/location.hpp"
#include "drop/schema/semantic_command.hpp"
#include "drop/schema/semantic_occupant.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/target.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/schema/pending.hpp"
#include "interaction/schema/state.hpp"
#include "item-reference/schema/board.hpp"

#include <cstdint>
#include <optional>
#include <string>

namespace serakki::interaction {

    serakki::drop::SemanticCommand drop(
        const State &state,
        Pending &pending,
        std::uint64_t interaction_id,
        const view::Target &target
    ) {
        pending.retire = interaction_id;
        const auto &gesture = state.active;
        if (!gesture || gesture->id != interaction_id || gesture->invalidated != view::Invalidation::none ||
            !gesture->hold) {
            throw error::make(
                serakki::error::WireErrorCode::interaction_retired,
                "Interaction no longer owns its source."
            );
        }
        return {gesture->hold, gesture->source, target.location, target.occupant};
    }

} // namespace serakki::interaction
