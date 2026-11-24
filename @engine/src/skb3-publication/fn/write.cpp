#include "skb3-publication/fn/write.hpp"

#include "board-view/fn/build.hpp"
#include "board-view/fn/write.hpp"
#include "board-view/schema/view.hpp"
#include "detail-view/fn/write.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "interaction-view/fn/write.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation-hint/fn/select.hpp"
#include "presentation-hint/fn/write.hpp"
#include "presentation-hint/schema/observation.hpp"
#include "presentation/schema/navigation.hpp"
#include "presentation/schema/state.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-publication/schema/reply.hpp"
#include "skb3-query/schema/operation.hpp"
#include "skb3-writer/fn/write.hpp"
#include "slot/schema/slot.hpp"
#include "space/fn/find.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <vector>

namespace serakki::skb3::publication {

    void write(Writer &writer, const Reply &reply) {
        const auto &presentation = reply.presentation;
        auto &runtime = reply.session;
        writer::begin(writer, serakki::skb3::message::Kind::query);
        writer::varint(writer, static_cast<std::uint64_t>(serakki::skb3::query::Operation::publication_read));
        writer::varint(writer, reply.sequence);
        writer::varint(writer, presentation.revision);
        writer::varint(writer, presentation.steps);
        writer::boolean(writer, presentation.reset_pending);
        writer::varint(writer, presentation.reset_revision);
        const auto *navigation =
            !presentation.navigation_baseline && presentation.navigation ? &*presentation.navigation : nullptr;
        writer::boolean(writer, navigation != nullptr);
        if (navigation) {
            writer::varint(writer, navigation->sequence);
            writer::boolean(writer, navigation->initialized);
        }

        std::optional<serakki::board::view::View> board;
        if (presentation.observation) {
            const auto space_id = runtime.header.current_space;
            const auto space_slot = serakki::space::find(runtime.spaces, space_id);
            if (space_slot == slot::kNoSlot) {
                throw error::make(
                    serakki::error::WireErrorCode::space_not_found,
                    {{serakki::error::FailureField::space, space_id}},
                    "Board Space is missing."
                );
            }
            board.emplace(serakki::board::view::build(runtime, space_slot, reply.conditions, reply.inputs));
        }
        writer::boolean(writer, board.has_value());
        if (board) {
            serakki::board::view::skb3::write(writer, *board, presentation.epoch, presentation.notice);
        }

        const auto watch_id = presentation.watch;
        writer::boolean(writer, watch_id.has_value());
        if (watch_id) {
            serakki::detail::view::skb3::write(
                writer,
                runtime,
                *watch_id,
                presentation.subject,
                reply.conditions,
                reply.inputs
            );
        }

        if (reply.interaction) {
            serakki::interaction::view::skb3::write(writer, runtime, *reply.interaction, reply.simple_mode);
        } else {
            writer::boolean(writer, false);
        }

        const auto hints = serakki::presentation::hint::select(
            presentation.facts,
            runtime.items,
            {
                .board = board ? &*board : nullptr,
                .previous = reply.previous,
                .watched = watch_id ? &presentation.subject : nullptr,
                .epoch = presentation.epoch,
                .reset_pending = presentation.reset_pending,
            }
        );
        writer::varint(writer, hints.size());
        for (const auto &entry : hints) {
            serakki::presentation::hint::skb3::write(writer, entry);
        }
    }

} // namespace serakki::skb3::publication
