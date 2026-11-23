#pragma once

#include "skb3-activation/schema/result.hpp"
#include "command-result/schema/advance.hpp"
#include "command-result/schema/hold.hpp"
#include "command-result/schema/job.hpp"
#include "drop/schema/result.hpp"
#include "item-relocate/schema/result.hpp"
#include "item-remove/schema/result.hpp"
#include "item-spawn/schema/result.hpp"
#include "receive/schema/result.hpp"

#include <optional>
#include <variant>

namespace serakki::command::result {

/*
 * Successful outcomes before SKB3 framing. Spawn names the live slot
 * for its reply. Removal carries a Records capture for the retired Item.
 */
using CommandResult = std::variant<
    std::monostate,
    bool,
    serakki::item::spawn::Result,
    serakki::item::remove::Result,
    JobSnapshot,
    std::optional<HoldResult>,
    serakki::item::relocate::Result,
    serakki::drop::Result,
    serakki::receive::Result,
    serakki::skb3::activation::Result,
    AdvanceResult>;

}
