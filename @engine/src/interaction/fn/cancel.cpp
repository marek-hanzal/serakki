#include "interaction/fn/cancel.hpp"

#include "interaction-view/schema/view.hpp"
#include "interaction/schema/pending.hpp"
#include "interaction/schema/state.hpp"
#include "item-hold/fn/release.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-reference/schema/board.hpp"

#include <cstdint>
#include <optional>

namespace serakki::interaction {

void cancel(serakki::runtime::Runtime &runtime, const State &state, Pending &pending, std::uint64_t interaction_id) {
    pending.retire = interaction_id;
    if (const auto &gesture = state.active; gesture && gesture->id == interaction_id && gesture->hold) {
        (void)serakki::item::hold::release(runtime, {gesture->source.id, gesture->hold});
    }
}

}
