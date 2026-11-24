#include "interaction/fn/start.hpp"

#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "interaction-view/schema/target.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/schema/pending.hpp"
#include "interaction/schema/state.hpp"
#include "item-hold/fn/acquire.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-reference/schema/board.hpp"

#include <cstdint>
#include <optional>
#include <string>

namespace serakki::interaction {

    bool start(
        serakki::session::Session &session,
        const State &state,
        Pending &pending,
        std::uint64_t interaction_id,
        const serakki::item::reference::Board &source
    ) {
        if (state.retired_through && interaction_id <= *state.retired_through) {
            return false;
        }
        if (state.active) {
            throw error::make(
                serakki::error::WireErrorCode::interaction_busy,
                {{serakki::error::FailureField::item_id, source.id}},
                "Another interaction owns the source."
            );
        }

        pending.retire = interaction_id;
        const auto hold = serakki::item::hold::acquire(session, source);
        if (!hold) {
            return false;
        }
        pending.start = view::View{
            .id = interaction_id,
            .hold = hold->hold_id,
            .source = source,
            .target = std::nullopt,
        };
        return true;
    }

} // namespace serakki::interaction
