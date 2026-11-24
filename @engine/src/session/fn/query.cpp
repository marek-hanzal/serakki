#include "session/fn/query.hpp"

#include "board-observation/fn/read.hpp"
#include "board-view/fn/build.hpp"
#include "board-view/fn/write.hpp"
#include "board-view/schema/notice.hpp"
#include "board/fn/layout.hpp"
#include "checkpoint/fn/read.hpp"
#include "checkpoint/fn/write.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"
#include "item-instances/fn/read.hpp"
#include "item-instances/fn/write.hpp"
#include "item-instances/schema/filter.hpp"
#include "item-state/fn/inspect.hpp"
#include "presentation/fn/context.hpp"
#include "presentation/schema/state.hpp"
#include "production/fn/status.hpp"
#include "random/schema/state.hpp"
#include "session-state/fn/write.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-publication/fn/write.hpp"
#include "skb3-publication/schema/reply.hpp"
#include "skb3-query/schema/operation.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-reply/fn/begin.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"
#include "slot/schema/slot.hpp"
#include "space/fn/find.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>

namespace serakki::session {

    namespace wire = skb3;
    using Operation = wire::query::Operation;

    using serakki::error::Failure;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;

    namespace {

        [[noreturn]] void invalid(const char *message) {
            throw error::make(WireErrorCode::invalid_message, message);
        }

    } // namespace

    void query(Session &session, std::string_view bytes, skb3::Writer &output) try {
        auto request = wire::reader::open(bytes);
        wire::reader::header(request, wire::message::Kind::query);
        const std::uint64_t raw_operation = wire::reader::varint(request);
        if (request.failed) {
            wire::reader::require_complete(request);
        }

        if (raw_operation < 64 || raw_operation > 72) {
            wire::reader::require_complete(request);
            if (raw_operation > 255) {
                invalid("Invalid op code.");
            }
            throw error::make(WireErrorCode::unsupported_operation, "Unknown query operation.");
        }
        const auto operation = static_cast<Operation>(raw_operation);
        const auto sequence = session.sequence;

        switch (operation) {
        case Operation::checkpoint_save: {
            wire::reader::require_complete(request);
            wire::writer::begin(output, wire::message::Kind::query);
            wire::writer::varint(output, raw_operation);
            serakki::checkpoint::skb3::write(output, session, sequence, session.random.words);
            return;
        }
        case Operation::publication_context: {
            wire::reader::require_complete(request);
            wire::writer::begin(output, wire::message::Kind::query);
            wire::writer::varint(output, raw_operation);
            serakki::presentation::skb3::context(output, session, session.presentation, sequence);
            return;
        }
        case Operation::publication_read: {
            const auto previous = serakki::board::observation::skb3::read(request);
            const auto &active = session.interaction.active;
            wire::publication::write(
                output,
                {
                    .presentation = session.presentation,
                    .session = session,
                    .conditions = session.condition_scratch,
                    .inputs = session.input_scratch,
                    .previous = previous ? &*previous : nullptr,
                    .interaction = active ? &*active : nullptr,
                    .sequence = sequence,
                    .simple_mode = session.simple_mode,
                }
            );
            return;
        }
        case Operation::board_read: {
            const Identity space =
                wire::reader::boolean(request) ? wire::reader::safe_int(request, true) : session.header.current_space;
            wire::reader::require_complete(request);
            wire::reply::begin(output, wire::message::Kind::query, raw_operation, sequence, session.identity_cursor);
            const auto space_slot = serakki::space::find(session.spaces, space);
            wire::writer::boolean(output, space_slot != slot::kNoSlot);
            if (space_slot != slot::kNoSlot) {
                const auto view =
                    serakki::board::view::build(session, space_slot, session.condition_scratch, session.input_scratch);
                serakki::board::view::skb3::write(output, view, session.presentation.epoch, {});
            }
            return;
        }
        case Operation::item_instances: {
            const auto filter = serakki::item::instances::skb3::read(request);
            wire::reply::begin(output, wire::message::Kind::query, raw_operation, sequence, session.identity_cursor);
            serakki::item::instances::skb3::write(output, session, filter);
            return;
        }
        case Operation::production_status: {
            const Identity owner = wire::reader::safe_int(request, true);
            wire::reader::require_complete(request);
            wire::reply::begin(output, wire::message::Kind::query, raw_operation, sequence, session.identity_cursor);
            serakki::production::skb3::status(output, session, owner, session.condition_scratch, session.input_scratch);
            return;
        }
        case Operation::board_layout: {
            const Identity space =
                wire::reader::boolean(request) ? wire::reader::safe_int(request, true) : session.header.current_space;
            wire::reader::require_complete(request);
            wire::reply::begin(output, wire::message::Kind::query, raw_operation, sequence, session.identity_cursor);
            serakki::board::skb3::layout(output, session, space);
            return;
        }
        case Operation::state_inspect: {
            const std::uint8_t focus_kind = wire::reader::u8(request);
            if (focus_kind == 0U) {
                wire::reader::require_complete(request);
                wire::reply::begin(
                    output,
                    wire::message::Kind::query,
                    raw_operation,
                    sequence,
                    session.identity_cursor
                );
                wire::writer::u8(output, 0);
                serakki::session::state::skb3::write(output, session, true);
            } else if (focus_kind == 1U) {
                const Identity item = wire::reader::safe_int(request, true);
                wire::reader::require_complete(request);
                wire::reply::begin(
                    output,
                    wire::message::Kind::query,
                    raw_operation,
                    sequence,
                    session.identity_cursor
                );
                serakki::item::state::skb3::inspect(output, session, item);
            } else {
                wire::reader::fail(request);
                wire::reader::require_complete(request);
            }
            return;
        }
        case Operation::checkpoint_validate: {
            (void)serakki::checkpoint::skb3::read(request, *session.config);
            wire::reply::begin(output, wire::message::Kind::query, raw_operation, sequence, session.identity_cursor);
            return;
        }
        }
    } catch (const Failure &) {
        throw;
    } catch (const std::invalid_argument &) {
        invalid("Invalid query value.");
    }

} // namespace serakki::session
