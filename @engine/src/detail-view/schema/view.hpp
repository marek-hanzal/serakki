#pragma once

#include "detail-view/schema/line.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <vector>

namespace serakki::detail::view {

    /*
     * One observed Item's computed Detail. A retired subject supplies its
     * identity and default material while its last Counter snapshot lives with
     * the watch. Slots borrow live state until this synchronous read ends.
     */
    struct View {
        serakki::slot::Slot live_slot;
        serakki::identity::Identity item;
        serakki::uid::Uid definition;
        serakki::uid::Uid default_material;
        std::optional<serakki::slot::Slot> active_job;
        bool is_action;
        bool has_visible_line;
        bool can_make;
        std::vector<Line> lines;
    };

} // namespace serakki::detail::view
