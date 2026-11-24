#include "skb3-command/fn/write.hpp"

#include "board-location/fn/write.hpp"
#include "drop/fn/write.hpp"
#include "drop/schema/result.hpp"
#include "error/fn/write.hpp"
#include "item-state/fn/write.hpp"
#include "job-state/fn/write.hpp"
#include "receive/fn/write.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "skb3-command/schema/reply.hpp"
#include "skb3-event/fn/write.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-reply/fn/begin.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <type_traits>
#include <variant>
#include <vector>

namespace serakki::item::relocate {
    struct Result;
}

namespace serakki::item::remove {
    struct Result;
}

namespace serakki::item::spawn {
    struct Result;
}

namespace serakki::item::activate {
    enum class Result : std::uint8_t;
}

namespace serakki::item::hold {
    struct Hold;
}

namespace serakki::job::state {
    struct JobState;
}

namespace serakki {
    namespace receive {
        struct Result;
    } // namespace receive

    namespace command {
        namespace result {
            struct AdvanceResult;
        } // namespace result
    } // namespace command
} // namespace serakki

namespace serakki::skb3::command {

    void write(Writer &writer, const Reply &reply) {
        serakki::skb3::reply::begin(
            writer,
            message::Kind::command,
            reply.operation,
            reply.sequence,
            reply.session.identity_cursor
        );
        writer::varint(writer, reply.published.size());
        for (std::uint32_t record_index : reply.published) {
            serakki::skb3::event::write(writer, reply.records.entries[record_index], reply.records);
        }
        writer::u8(writer, reply.failure ? 1U : 0U);
        if (reply.failure) {
            serakki::error::skb3::write(writer, *reply.failure);
        } else {
            std::visit(
                [&](const auto &e) {
                    using T = std::decay_t<decltype(e)>;
                    if constexpr (std::is_same_v<T, std::monostate>) {
                        // Empty positional result -> decoded as null by host for void ops.
                    } else if constexpr (std::is_same_v<T, bool>) {
                        writer::boolean(writer, e);
                    } else if constexpr (std::is_same_v<T, serakki::command::result::AdvanceResult>) {
                        writer::varint(writer, e.simulated_ms);
                    } else if constexpr (std::is_same_v<T, serakki::item::spawn::Result>) {
                        serakki::item::state::skb3::write(writer, reply.session, e.item_slot, true);
                    } else if constexpr (std::is_same_v<T, serakki::item::remove::Result>) {
                        serakki::item::state::skb3::write(writer, reply.records.captures[e.capture]);
                    } else if constexpr (std::is_same_v<T, serakki::job::state::JobState>) {
                        serakki::job::state::skb3::write(
                            writer,
                            e.id,
                            e.owner,
                            e.recipe,
                            e.duration_ms,
                            e.remaining_ms
                        );
                    } else if constexpr (std::is_same_v<T, std::optional<serakki::item::hold::Hold>>) {
                        writer::boolean(writer, e.has_value());
                        if (e) {
                            writer::varint(writer, e->item_id);
                            writer::varint(writer, e->hold_id);
                        }
                    } else if constexpr (std::is_same_v<T, serakki::item::relocate::Result>) {
                        writer::varint(writer, e.item);
                        writer::varint(writer, e.def_uid);
                        serakki::board::location::skb3::write(writer, e.previous);
                        serakki::board::location::skb3::write(writer, e.location);
                    } else if constexpr (std::is_same_v<T, serakki::drop::Result>) {
                        serakki::drop::skb3::write(writer, e);
                    } else if constexpr (std::is_same_v<T, serakki::receive::Result>) {
                        serakki::receive::skb3::write(writer, e, reply.records);
                    } else if constexpr (std::is_same_v<T, serakki::item::activate::Result>) {
                        writer::u8(writer, static_cast<std::uint8_t>(e));
                    }
                },
                reply.result
            );
        }
    }

} // namespace serakki::skb3::command
