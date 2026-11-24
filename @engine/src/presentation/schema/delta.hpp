#pragma once

#include "board-view/schema/notice.hpp"
#include "detail-subject/schema/subject.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/navigation.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::presentation {

    /*
     * Staged presentation changes for one command. Session publishes them
     * after the Session transaction commits.
     */
    struct Delta {
        /* Number of simulation steps to add to the presentation clock. */
        std::uint64_t steps = 0;

        /* Replacement Detail subject or terminal snapshot, when it changed. */
        std::optional<serakki::detail::subject::Subject> subject;

        /* Live navigation to publish, when the current observation admits it. */
        std::optional<Navigation> navigation;

        /* Notice to attach to the rebuilt Board or the navigation destination. */
        std::optional<serakki::board::view::Notice> notice;

        /* The command starts a new Board lifetime and advances the epoch. */
        bool board_retired = false;

        /* Rebuild or overflow requests a baseline and clears pending facts. */
        bool reset = false;

        /* Ordered facts ready to append when this command commits. */
        std::vector<serakki::presentation::fact::Fact> facts;
    };

} // namespace serakki::presentation
