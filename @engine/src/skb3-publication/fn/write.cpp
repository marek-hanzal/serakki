#include "skb3-publication/fn/write.hpp"
#include "skb3/service/writer.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-query/schema/operation.hpp"
#include "presentation-hint/schema/hint.hpp"
#include "projection/projection.hpp"
#include "runtime/service/runtime.hpp"
#include "session/presentation.hpp"
#include "skb3-board/fn/write.hpp"
#include "skb3-detail/fn/write.hpp"
#include "skb3-hint/fn/write.hpp"
#include "skb3-interaction-view/fn/write.hpp"
#include "skb3-publication/schema/reply.hpp"
#include "board-view/schema/view.hpp"
#include "interaction-view/schema/view.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::skb3::publication {

void write(Writer &writer, const Reply &reply) {
    const auto &presentation = reply.presentation;
    auto &runtime = reply.runtime;
    writer.begin(serakki::skb3::message::Kind::query);
    writer.varint(static_cast<std::uint64_t>(serakki::skb3::query::Operation::publication_read));
    writer.varint(reply.sequence);
    writer.varint(presentation.revision());
    writer.varint(presentation.steps());
    writer.bool_val(presentation.reset_pending());
    writer.varint(presentation.reset_revision());
    const auto navigation = presentation.navigation();
    writer.bool_val(navigation.has_value());
    if (navigation) {
        writer.varint(navigation->sequence);
        writer.bool_val(navigation->initialized);
    }

    const auto board = presentation.observes_board()
        ? std::optional{reply.projection.build_board(runtime, runtime.current_space())}
        : std::nullopt;
    writer.bool_val(board.has_value());
    if (board) board::write(writer, *board, presentation.epoch(), presentation.board_notice());

    const auto watch_id = presentation.watch_id();
    writer.bool_val(watch_id.has_value());
    if (watch_id) detail::write(writer, runtime, reply.projection, *watch_id, presentation.watched_subject());

    if (const auto &interaction = presentation.interaction()) {
        interaction::view::write(writer, runtime, *interaction, reply.movement, reply.simple_mode);
    } else {
        writer.bool_val(false);
    }

    const auto hints = presentation.select_hints(runtime, board ? &*board : nullptr, reply.previous);
    writer.varint(hints.size());
    for (const auto &entry : hints) hint::write(writer, entry);
}

}
