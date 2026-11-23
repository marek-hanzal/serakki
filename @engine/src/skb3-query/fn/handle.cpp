#include "skb3-query/fn/handle.hpp"

#include "board-view/fn/build.hpp"
#include "board-view/schema/notice.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "presentation/schema/state.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-board-observation/fn/read.hpp"
#include "skb3-board-text/fn/write.hpp"
#include "skb3-board/fn/write.hpp"
#include "skb3-checkpoint/fn/read.hpp"
#include "skb3-checkpoint/fn/write.hpp"
#include "skb3-instances/fn/read.hpp"
#include "skb3-instances/fn/write.hpp"
#include "skb3-item-inspection/fn/write.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-production-status/fn/write.hpp"
#include "skb3-publication-context/fn/write.hpp"
#include "skb3-publication/fn/write.hpp"
#include "skb3-publication/schema/reply.hpp"
#include "skb3-query/schema/context.hpp"
#include "skb3-query/schema/operation.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-reply/fn/begin.hpp"
#include "skb3-state/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"
#include "studio-instances/schema/filter.hpp"

#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>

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
    auto &runtime = context.runtime;
    const auto sequence = context.sequence;

    switch (operation) {
    case Operation::checkpoint_save: {
        reader::require_complete(request);
        writer::begin(output, message::Kind::query);
        writer::varint(output, raw_operation);
        checkpoint::write(output, runtime, sequence, context.random_words);
        return;
    }
    case Operation::publication_context: {
        reader::require_complete(request);
        writer::begin(output, message::Kind::query);
        writer::varint(output, raw_operation);
        publication::context::write(output, runtime, context.presentation, sequence);
        return;
    }
    case Operation::publication_read: {
        const auto previous = board::observation::read(request);
        publication::write(
            output,
            {
                .presentation = context.presentation,
                .runtime = runtime,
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
        const Identity space = reader::boolean(request) ? reader::safe_int(request, true) : runtime.current_space();
        reader::require_complete(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, runtime.identity_cursor());
        const bool found = runtime.spaces().find(space) != neon::kNoSlot;
        writer::boolean(output, found);
        if (found) {
            const auto view = serakki::board::view::build(runtime, space, context.conditions, context.inputs);
            board::write(output, view, context.presentation.epoch, {});
        }
        return;
    }
    case Operation::studio_instances: {
        const auto filter = instances::read(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, runtime.identity_cursor());
        instances::write(output, runtime, filter);
        return;
    }
    case Operation::studio_production_status: {
        const Identity owner = reader::safe_int(request, true);
        reader::require_complete(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, runtime.identity_cursor());
        production::status::write(output, runtime, owner, context.conditions, context.inputs);
        return;
    }
    case Operation::studio_board_text: {
        const Identity space = reader::boolean(request) ? reader::safe_int(request, true) : runtime.current_space();
        reader::require_complete(request);
        reply::begin(output, message::Kind::query, raw_operation, sequence, runtime.identity_cursor());
        board::text::write(output, runtime, space);
        return;
    }
    case Operation::studio_inspect_state: {
        const std::uint8_t focus_kind = reader::u8(request);
        if (focus_kind == 0U) {
            reader::require_complete(request);
            reply::begin(output, message::Kind::query, raw_operation, sequence, runtime.identity_cursor());
            writer::u8(output, 0);
            state::write(output, runtime, true);
        } else if (focus_kind == 1U) {
            const Identity item = reader::safe_int(request, true);
            reader::require_complete(request);
            reply::begin(output, message::Kind::query, raw_operation, sequence, runtime.identity_cursor());
            item::inspection::write(output, runtime, item);
        } else {
            reader::fail(request);
            reader::require_complete(request);
        }
        return;
    }
    case Operation::checkpoint_validate: {
        (void)checkpoint::read(request, runtime.config());
        reply::begin(output, message::Kind::query, raw_operation, sequence, runtime.identity_cursor());
        return;
    }
    }
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    invalid("Invalid query value.");
}

}
