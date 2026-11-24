#include "presentation/fn/apply.hpp"

#include "board-view/schema/notice.hpp"
#include "detail-subject/schema/subject.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/delta.hpp"
#include "presentation/schema/navigation.hpp"
#include "presentation/schema/state.hpp"

#include <optional>
#include <utility>
#include <vector>

namespace serakki::presentation {

    void apply(State &state, Delta delta) noexcept {
        state.steps += delta.steps;
        if (delta.subject) {
            state.subject = std::move(*delta.subject);
        }
        if (delta.navigation || delta.notice) {
            state.notice = delta.notice;
        }
        if (delta.navigation) {
            state.navigation = delta.navigation;
        }
        if (delta.board_retired) {
            ++state.epoch;
        }
        if (delta.reset) {
            state.reset_pending = true;
            ++state.reset_revision;
            state.facts.clear();
        } else {
            for (auto &fact : delta.facts) {
                state.facts.push_back(std::move(fact));
            }
        }
    }

} // namespace serakki::presentation
