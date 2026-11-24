#pragma once

#include "move/schema/selection.hpp"
#include "outcome-plan/schema/atmosphere.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome-plan/schema/navigation.hpp"
#include "outcome-plan/schema/order.hpp"
#include "outcome-plan/schema/placement.hpp"
#include "outcome-plan/schema/playlist.hpp"
#include "outcome-plan/schema/remove.hpp"
#include "outcome-plan/schema/replace.hpp"
#include "outcome-plan/schema/reset.hpp"
#include "outcome-plan/schema/time.hpp"
#include "outcome-plan/schema/transfer.hpp"

#include <variant>

namespace serakki::outcome::plan {

    /*
     * One selected operation ready for application. The executor visits these
     * values in order and rechecks the live identities where each effect writes.
     */
    using Effect = std::variant<
        Counter,
        Transfer,
        Time,
        Atmosphere,
        Playlist,
        Remove,
        Replace,
        Navigation,
        Reset,
        Placement,
        serakki::move::Selection,
        Order>;

} // namespace serakki::outcome::plan
