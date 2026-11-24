#pragma once

#include "board-view/schema/notice.hpp"
#include "detail-subject/schema/subject.hpp"
#include "item-state/schema/item_state.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/navigation.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::presentation {

    /*
     * The Session's presentation state between commands and host reads.
     * Selection and acknowledgements govern which committed facts remain pending.
     */
    struct State {
        /* Highest accepted selection revision. */
        std::uint64_t revision = 0;

        /* Revision of the active Board observation, when the host observes one. */
        std::optional<std::uint64_t> observation;

        /* Commit sequence when the Board observation began. */
        std::uint64_t observed_after = 0;

        /* Host identity of the current Detail watch, when present. */
        std::optional<std::uint64_t> watch;

        /* Live Item or retained removal snapshot for that watch. */
        serakki::detail::subject::Subject subject{};

        /* Board lifetime used to match the host's previous Board. */
        std::uint64_t epoch = 0;

        /* Total committed simulation steps used by the presentation clock. */
        std::uint64_t steps = 0;

        /* Revision that identifies the baseline the host must acknowledge. */
        std::uint64_t reset_revision = 0;

        /* Incremental facts are suppressed while the baseline is outstanding. */
        bool reset_pending = false;

        /* A host-requested baseline hides live navigation until its ACK. */
        bool navigation_baseline = false;

        /* Latest eligible navigation awaiting an acknowledgement. */
        std::optional<Navigation> navigation;

        /* Rebuild or retirement notice attached to the current Board. */
        std::optional<serakki::board::view::Notice> notice;

        /* Pending facts in command order. Session reserves the full fact limit. */
        std::vector<serakki::presentation::fact::Fact> facts;
    };

} // namespace serakki::presentation
