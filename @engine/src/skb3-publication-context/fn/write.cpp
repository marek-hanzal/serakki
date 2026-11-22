#include "skb3-publication-context/fn/write.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "session/presentation.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"
#include "detail-subject/schema/subject.hpp"
#include "item-state/schema/item_state.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <optional>

namespace serakki::skb3::publication::context {

void write(
    Writer &writer,
    const serakki::runtime::Runtime &runtime,
    const neon::Presentation &presentation,
    std::uint64_t sequence
) {
    serakki::uid::Uid definition = 0;
    const auto space = runtime.spaces().find(runtime.current_space());
    if (space != neon::kNoSlot) {
        definition = runtime.config().space(runtime.spaces()[space].active_def).uid;
    }
    writer::varint(writer, sequence);
    writer::varint(writer, runtime.identity_cursor());
    writer::u8(writer, presentation.has_board_facts() ? 1U : 0U);
    writer::varint(writer, runtime.time().milliseconds);
    writer::varint(writer, runtime.current_space());
    writer::varint(writer, definition);
    writer::optional_varint(writer, runtime.playlist_uid() ? std::optional<std::uint64_t>{runtime.playlist_uid()} : std::nullopt);
    writer::varint(writer, presentation.epoch());
    const auto watch = presentation.watch_id();
    const auto &subject = presentation.watched_subject();
    writer::optional_varint(writer, watch);
    writer::optional_varint(writer, (watch && !subject.removed) ? std::optional{subject.item_id} : std::nullopt);
    writer::varint(writer, static_cast<std::uint64_t>(runtime.items().count()));
    writer::varint(writer, static_cast<std::uint64_t>(runtime.jobs().count()));
    writer::varint(writer, static_cast<std::uint64_t>(runtime.spaces().count()));
}

}
