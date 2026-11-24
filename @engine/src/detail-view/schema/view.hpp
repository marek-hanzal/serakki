#pragma once

#include "detail-view/schema/line.hpp"
#include "detail-view/schema/work.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <vector>

namespace serakki::detail::view {

    /*
     * One observed Item's computed Detail. A retired subject supplies its
     * identity and default material while its last Counter snapshot lives with
     * the watch. The live slot borrows Item state until this read ends.
     */
    struct View {
        serakki::slot::Slot live_slot;
        serakki::identity::Identity item;
        serakki::uid::Uid definition;
        serakki::uid::Uid default_material;
        /* Paid Job progress shared by the Recipe line and the Item summary. */
        std::optional<Work> active_job;
        bool is_action;
        bool has_visible_line;
        bool can_make;
        std::vector<Line> lines;
    };

} // namespace serakki::detail::view
