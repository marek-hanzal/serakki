#include "presentation/fn/context.hpp"

#include "clock/schema/clock.hpp"
#include "config/schema/config.hpp"
#include "detail-subject/schema/subject.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "presentation/schema/state.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <vector>

namespace serakki::presentation::skb3 {

    namespace wire = serakki::skb3;

    void context(
        serakki::skb3::Writer &writer,
        const serakki::session::Session &session,
        const serakki::presentation::State &presentation,
        std::uint64_t sequence
    ) {
        serakki::uid::Uid definition = 0;
        const auto space = serakki::space::find(session.spaces, session.header.current_space);
        if (space != slot::kNoSlot) {
            definition = session.config->spaces.entries[session.spaces.rows[space].active_def].uid;
        }
        wire::writer::varint(writer, sequence);
        wire::writer::varint(writer, session.identity_cursor);
        wire::writer::u8(writer, presentation.observation && !presentation.facts.empty() ? 1U : 0U);
        wire::writer::varint(writer, session.header.time.milliseconds);
        wire::writer::varint(writer, session.header.current_space);
        wire::writer::varint(writer, definition);
        wire::writer::optional_varint(
            writer,
            session.header.playlist_uid ? std::optional<std::uint64_t>{session.header.playlist_uid} : std::nullopt
        );
        wire::writer::varint(writer, presentation.epoch);
        const auto watch = presentation.watch;
        const auto &subject = presentation.subject;
        wire::writer::optional_varint(writer, watch);
        wire::writer::optional_varint(
            writer,
            (watch && !subject.removed) ? std::optional{subject.item_id} : std::nullopt
        );
        wire::writer::varint(writer, static_cast<std::uint64_t>(session.items.live_count));
        wire::writer::varint(writer, static_cast<std::uint64_t>(session.jobs.live_count));
        wire::writer::varint(writer, static_cast<std::uint64_t>(session.spaces.live_count));
    }

} // namespace serakki::presentation::skb3
