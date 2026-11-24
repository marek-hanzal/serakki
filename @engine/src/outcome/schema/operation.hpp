#pragma once

/* Complete types of the Operation variant's alternatives. */
// IWYU pragma: begin_exports
#include "outcome/schema/atmosphere.hpp"
#include "outcome/schema/counter.hpp"
#include "outcome/schema/move.hpp"
#include "outcome/schema/navigation.hpp"
#include "outcome/schema/order.hpp"
#include "outcome/schema/placement.hpp"
#include "outcome/schema/playlist.hpp"
#include "outcome/schema/remove.hpp"
#include "outcome/schema/replace.hpp"
#include "outcome/schema/reset.hpp"
#include "outcome/schema/time.hpp"
#include "outcome/schema/transfer.hpp"
// IWYU pragma: end_exports

#include <variant>

namespace serakki::outcome {

    /* Compiled arguments for one effect that planning resolves against a snapshot. */
    using Operation = std::variant<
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
        Move,
        Order>;

} // namespace serakki::outcome
