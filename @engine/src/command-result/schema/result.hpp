#pragma once

#include "skb3-activation/schema/result.hpp"
#include "command-result/schema/advance.hpp"
#include "command-result/schema/hold.hpp"
#include "command-result/schema/job.hpp"
#include "drop/schema/result.hpp"
#include "item-relocate/schema/result.hpp"
#include "item-remove/schema/result.hpp"
#include "receive/schema/result.hpp"
#include "slot/schema/slot.hpp"

#include <optional>
#include <variant>

namespace serakki::command::result {

/*
 * Successful outcomes before SKB3 framing. Slot refers to the live Item
 * of a successful spawn. The terminal alternative uses its own Records
 * capture, since the removed Item can no longer be read from Runtime.
 */
using CommandResult = std::variant<
    std::monostate,
    bool,
    serakki::slot::Slot, // live spawned item slot
    serakki::item::remove::Result,
    JobSnapshot,
    std::optional<HoldResult>,
    serakki::item::relocate::Result,
    serakki::drop::Result,
    serakki::receive::Result,
    serakki::skb3::activation::Result,
    AdvanceResult>;

}
