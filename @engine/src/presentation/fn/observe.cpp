#include "presentation/fn/observe.hpp"

#include "board-view/schema/notice.hpp"
#include "detail-subject/schema/subject.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "presentation/fn/reset.hpp"
#include "presentation/schema/navigation.hpp"
#include "presentation/schema/state.hpp"

#include <cstdint>
#include <optional>

namespace serakki::presentation {

    void observe(
        State &state,
        std::uint64_t revision,
        std::optional<std::uint64_t> observation,
        std::optional<std::uint64_t> watch,
        serakki::identity::Identity target,
        std::uint64_t sequence
    ) {
        if (revision <= state.revision) {
            return;
        }
        if (observation != state.observation) {
            reset(state);
            state.notice.reset();
            state.navigation.reset();
            state.observed_after = sequence;
        }
        if (watch != state.watch) {
            state.subject = {target, {}, 0};
        }
        state.revision = revision;
        state.observation = observation;
        state.watch = watch;
    }

} // namespace serakki::presentation
