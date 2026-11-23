#include "interaction/fn/start.hpp"

#include "error/failure.hpp"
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
    serakki::runtime::Runtime &runtime,
    const State &state,
    Pending &pending,
    std::uint64_t interaction_id,
    const serakki::item::reference::Board &source
) {
    if (state.retired_through && interaction_id <= *state.retired_through) return false;
    if (state.active) {
        throw neon::Failure(
            neon::WireErrorCode::interaction_busy,
            {{neon::FailureField::item_id, source.id}},
            "Another interaction owns the source."
        );
    }

    pending.retire = interaction_id;
    const auto hold = serakki::item::hold::acquire(runtime, source);
    if (!hold) return false;
    pending.start = view::View{
        .id = interaction_id,
        .hold = hold->hold_id,
        .source = source,
        .target = std::nullopt,
    };
    return true;
}

}
