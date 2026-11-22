#include "skb3-board/fn/write.hpp"
#include "board-view/schema/notice.hpp"
#include "board-view/schema/view.hpp"
#include "skb3/service/writer.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "skb3-atmosphere-transition/fn/write.hpp"
#include "board-view/schema/actor.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::skb3::board {

void write(
    Writer &writer,
    const serakki::board::view::View &board,
    std::uint64_t epoch,
    const std::optional<serakki::board::view::Notice> &notice
) {
    writer.varint(epoch);
    writer.varint(board.space);
    writer.varint(board.space_uid);
    writer.bool_val(notice.has_value());
    if (notice) {
        writer.varint(notice->sequence);
        const bool destroyed = notice->destroyed_space_uid != 0;
        writer.bool_val(destroyed);
        if (destroyed) writer.varint(notice->destroyed_space_uid);
        writer.varint(notice->dest_space_uid);
        if (destroyed) writer.bool_val(notice->home);
    }
    writer.varint(board.actors.size());
    for (const auto &actor : board.actors) {
        writer.varint(actor.id);
        writer.varint(actor.item_uid);
        writer.varint(actor.position.x);
        writer.varint(actor.position.y);
        writer.varint(actor.material_uid);
        const bool has_job_progress = actor.duration_ms > 0;
        const std::uint8_t flags = static_cast<std::uint8_t>(
            (actor.running ? 1U : 0U) | (actor.shortcut ? 2U : 0U) | (has_job_progress ? 4U : 0U)
        );
        writer.u8(flags);
        if (has_job_progress) {
            writer.varint(actor.remaining_ms);
            writer.varint(actor.duration_ms);
        }
    }
    writer.bool_val(board.atmosphere_uid != 0);
    if (board.atmosphere_uid != 0) writer.varint(board.atmosphere_uid);
    writer.bool_val(board.transition.has_value());
    if (board.transition) serakki::skb3::atmosphere::transition::write(writer, *board.transition);
}

}
