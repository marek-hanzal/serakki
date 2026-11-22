#include "skb3-command/fn/write.hpp"
#include "skb3/service/writer.hpp"
#include "skb3-message/schema/kind.hpp"
#include "movement/movement.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-command/schema/reply.hpp"
#include "skb3-drop/fn/write.hpp"
#include "skb3-event/fn/write.hpp"
#include "skb3-failure/fn/write.hpp"
#include "skb3-item-state/fn/write.hpp"
#include "skb3-job-state/fn/write.hpp"
#include "skb3-receive/fn/write.hpp"
#include "skb3-reply/fn/begin.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <type_traits>
#include <variant>

namespace serakki {
namespace command {
namespace result {
struct AdvanceResult;
struct HoldResult;
struct JobSnapshot;
struct RelocationResult;
struct TerminalResult;
}  // namespace result
}  // namespace command
namespace skb3 {
namespace activation {
enum class Result : std::uint8_t;
}  // namespace activation
}  // namespace skb3
}  // namespace serakki

namespace serakki::skb3::command {

void write(Writer &writer, const Reply &reply) {
    serakki::skb3::reply::begin(
        writer, message::Kind::command, reply.operation, reply.sequence, reply.runtime.identity_cursor()
    );
    writer.varint(reply.published.size());
    for (std::uint32_t record_index : reply.published) {
        serakki::skb3::event::write(writer, reply.records.at(record_index), reply.records);
    }
    writer.u8(reply.failure ? 1U : 0U);
    if (reply.failure) {
        serakki::skb3::failure::write(writer, *reply.failure);
    } else {
        std::visit(
            [&](const auto &e) {
                using T = std::decay_t<decltype(e)>;
                if constexpr (std::is_same_v<T, std::monostate>) {
                    // Empty positional result -> decoded as null by host for void ops.
                } else if constexpr (std::is_same_v<T, bool>) {
                    writer.bool_val(e);
                } else if constexpr (std::is_same_v<T, serakki::command::result::AdvanceResult>) {
                    writer.varint(e.simulated_ms);
                } else if constexpr (std::is_same_v<T, serakki::slot::Slot>) {
                    serakki::skb3::item::state::write(writer, reply.runtime, e, true);
                } else if constexpr (std::is_same_v<T, serakki::command::result::TerminalResult>) {
                    serakki::skb3::item::state::write(writer, reply.records.capture(e.capture));
                } else if constexpr (std::is_same_v<T, serakki::command::result::JobSnapshot>) {
                    serakki::skb3::job::state::write(writer, e.id, e.owner, e.recipe, e.duration_ms, e.remaining_ms);
                } else if constexpr (std::is_same_v<T, std::optional<serakki::command::result::HoldResult>>) {
                    writer.bool_val(e.has_value());
                    if (e) {
                        writer.varint(e->item);
                        writer.varint(e->hold);
                    }
                } else if constexpr (std::is_same_v<T, serakki::command::result::RelocationResult>) {
                    writer.varint(e.item);
                    writer.varint(e.def_uid);
                    writer.write_loc(e.previous);
                    writer.write_loc(e.location);
                } else if constexpr (std::is_same_v<T, neon::DropResult>) {
                    serakki::skb3::drop::write(writer, e);
                } else if constexpr (std::is_same_v<T, neon::ReceiveResult>) {
                    serakki::skb3::receive::write(writer, e, reply.records);
                } else if constexpr (std::is_same_v<T, serakki::skb3::activation::Result>) {
                    writer.u8(static_cast<std::uint8_t>(e));
                }
            },
            reply.result
        );
    }
}

}
