#include "board-view/fn/write.hpp"

#include "atmosphere-state/fn/write.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-view/schema/actor.hpp"
#include "board-view/schema/notice.hpp"
#include "board-view/schema/view.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::board::view::skb3 {

    namespace wire = serakki::skb3;

    void write(
        serakki::skb3::Writer &writer,
        const serakki::board::view::View &board,
        std::uint64_t epoch,
        const std::optional<serakki::board::view::Notice> &notice
    ) {
        wire::writer::varint(writer, epoch);
        wire::writer::varint(writer, board.space);
        wire::writer::varint(writer, board.space_uid);
        wire::writer::boolean(writer, notice.has_value());
        if (notice) {
            wire::writer::varint(writer, notice->sequence);
            const bool destroyed = notice->destroyed_space_uid != 0;
            wire::writer::boolean(writer, destroyed);
            if (destroyed) {
                wire::writer::varint(writer, notice->destroyed_space_uid);
            }
            wire::writer::varint(writer, notice->dest_space_uid);
            if (destroyed) {
                wire::writer::boolean(writer, notice->home);
            }
        }
        wire::writer::varint(writer, board.actors.size());
        for (const auto &actor : board.actors) {
            wire::writer::varint(writer, actor.id);
            wire::writer::varint(writer, actor.item_uid);
            wire::writer::varint(writer, actor.position.x);
            wire::writer::varint(writer, actor.position.y);
            wire::writer::varint(writer, actor.material_uid);
            const bool has_job_progress = actor.duration_ms > 0;
            const std::uint8_t flags = static_cast<std::uint8_t>(
                (actor.running ? 1U : 0U) | (actor.shortcut ? 2U : 0U) | (has_job_progress ? 4U : 0U)
            );
            wire::writer::u8(writer, flags);
            if (has_job_progress) {
                wire::writer::varint(writer, actor.remaining_ms);
                wire::writer::varint(writer, actor.duration_ms);
            }
        }
        wire::writer::boolean(writer, board.atmosphere_uid != 0);
        if (board.atmosphere_uid != 0) {
            wire::writer::varint(writer, board.atmosphere_uid);
        }
        wire::writer::boolean(writer, board.transition.has_value());
        if (board.transition) {
            serakki::atmosphere::state::skb3::write(writer, *board.transition);
        }
    }

} // namespace serakki::board::view::skb3
