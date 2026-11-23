#include "skb3-query/fn/handle.hpp"

#include "board-view/fn/build.hpp"
#include "board-view/schema/notice.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "presentation/schema/state.hpp"
#include "space/fn/find.hpp"
#include "session/schema/session.hpp"
#include "board-observation/fn/read.hpp"
#include "board/fn/layout.hpp"
#include "board-view/fn/write.hpp"
#include "checkpoint/fn/read.hpp"
#include "checkpoint/fn/write.hpp"
#include "item-instances/fn/read.hpp"
#include "item-instances/fn/write.hpp"
#include "item-state/fn/inspect.hpp"
#include "skb3-message/schema/kind.hpp"
#include "production/fn/status.hpp"
#include "presentation/fn/context.hpp"
#include "skb3-publication/fn/write.hpp"
#include "skb3-publication/schema/reply.hpp"
#include "skb3-query/schema/context.hpp"
#include "skb3-query/schema/operation.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-reply/fn/begin.hpp"
#include "session-state/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"
#include "item-instances/schema/filter.hpp"
#include "session/schema/header.hpp"

#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <memory>

namespace serakki::skb3::query {

using neon::Failure;
using neon::WireErrorCode;
using serakki::identity::Identity;

namespace {

[[noreturn]] void invalid(const char *message) {
    throw Failure(WireErrorCode::invalid_message, message);
}

}

void handle(std::string_view bytes, Writer &output, const Context &context) try {
    auto request = reader::open(bytes);
    reader::header(request, message::Kind::query);
    const std::uint64_t raw_operation = reader::varint(request);
    if (request.failed) reader::require_complete(request);

    if (raw_operation < 64 || raw_operation > 72) {
        reader::require_complete(request);
        if (raw_operation > 255) invalid("Invalid op code.");
        throw Failure(WireErrorCode::unsupported_operation, "Unknown query operation.");
    }
    const auto operation = static_cast<Operation>(raw_operation);
    auto &session = context.session;
    const auto sequence = context.sequence;

    switch (operation) {
    case Operation::checkpoint_save: {
        reader::require_complete(request);
        writer::begin(output, message::Kind::query);
        writer::varint(output, raw_operation);
        serakki::checkpoint::skb3::write(output, session, sequence, context.random_words);
        return;
    }
    case Operation::publication_context: {
        reader::require_complete(request);
        writer::begin(output, message::Kind::query);
        writer::varint(output, raw_operation);
        serakki::presentation::skb3::context(output, session, context.presentation, sequence);
        return;
    }
    case Operation::publication_read: {
        const auto previous = serakki::board::observation::skb3::read(request);
        publication::write(
            output,
            {
                .presentation = context.presentation,
                .session = session,
                .conditions = context.conditions,
                .inputs = context.inputs,
                .previous = previous ? &*previous : nullptr,
                .interaction = context.interaction,
                .sequence = sequence,
                .simple_mode = context.simple_mode,
            }
        );
        return;
    }
    case Operation::board_read: {
        const Identity space = reader::boolean(request) ? reader::safe_int(request, true) : session.header.current_space;
        reader::require_complete(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, session.identity_cursor);
        const bool found = serakki::space::find(session.spaces, space) != neon::kNoSlot;
        writer::boolean(output, found);
        if (found) {
            const auto view = serakki::board::view::build(session, space, context.conditions, context.inputs);
            serakki::board::view::skb3::write(output, view, context.presentation.epoch, {});
        }
        return;
    }
    case Operation::item_instances: {
        const auto filter = serakki::item::instances::skb3::read(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, session.identity_cursor);
        serakki::item::instances::skb3::write(output, session, filter);
        return;
    }
    case Operation::production_status: {
        const Identity owner = reader::safe_int(request, true);
        reader::require_complete(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, session.identity_cursor);
        serakki::production::skb3::status(output, session, owner, context.conditions, context.inputs);
        return;
    }
    case Operation::board_layout: {
        const Identity space = reader::boolean(request) ? reader::safe_int(request, true) : session.header.current_space;
        reader::require_complete(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, session.identity_cursor);
        serakki::board::skb3::layout(output, session, space);
        return;
    }
    case Operation::state_inspect: {
        const std::uint8_t focus_kind = reader::u8(request);
        if (focus_kind == 0U) {
            reader::require_complete(request);
            reply::begin(output, message::Kind::query, raw_operation, sequence, session.identity_cursor);
            writer::u8(output, 0);
            serakki::session::state::skb3::write(output, session, true);
        } else if (focus_kind == 1U) {
            const Identity item = reader::safe_int(request, true);
            reader::require_complete(request);
            reply::begin(output, message::Kind::query, raw_operation, sequence, session.identity_cursor);
            serakki::item::state::skb3::inspect(output, session, item);
        } else {
            reader::fail(request);
            reader::require_complete(request);
        }
        return;
    }
    case Operation::checkpoint_validate: {
        (void)serakki::checkpoint::skb3::read(request, *session.config);
        reply::begin(output, message::Kind::query, raw_operation, sequence, session.identity_cursor);
        return;
    }
    }
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    invalid("Invalid query value.");
}

}
