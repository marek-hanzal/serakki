#include "skb3-board/fn/write.hpp"

#include "board-view/schema/notice.hpp"
#include "board-view/schema/view.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "skb3-atmosphere-transition/fn/write.hpp"
#include "board-view/schema/actor.hpp"
#include "skb3-writer/fn/write.hpp"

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
    writer::varint(writer, epoch);
    writer::varint(writer, board.space);
    writer::varint(writer, board.space_uid);
    writer::boolean(writer, notice.has_value());
    if (notice) {
        writer::varint(writer, notice->sequence);
        const bool destroyed = notice->destroyed_space_uid != 0;
        writer::boolean(writer, destroyed);
        if (destroyed) writer::varint(writer, notice->destroyed_space_uid);
        writer::varint(writer, notice->dest_space_uid);
        if (destroyed) writer::boolean(writer, notice->home);
    }
    writer::varint(writer, board.actors.size());
    for (const auto &actor : board.actors) {
        writer::varint(writer, actor.id);
        writer::varint(writer, actor.item_uid);
        writer::varint(writer, actor.position.x);
        writer::varint(writer, actor.position.y);
        writer::varint(writer, actor.material_uid);
        const bool has_job_progress = actor.duration_ms > 0;
        const std::uint8_t flags = static_cast<std::uint8_t>(
            (actor.running ? 1U : 0U) | (actor.shortcut ? 2U : 0U) | (has_job_progress ? 4U : 0U)
        );
        writer::u8(writer, flags);
        if (has_job_progress) {
            writer::varint(writer, actor.remaining_ms);
            writer::varint(writer, actor.duration_ms);
        }
    }
    writer::boolean(writer, board.atmosphere_uid != 0);
    if (board.atmosphere_uid != 0) writer::varint(writer, board.atmosphere_uid);
    writer::boolean(writer, board.transition.has_value());
    if (board.transition) serakki::skb3::atmosphere::transition::write(writer, *board.transition);
}

}
