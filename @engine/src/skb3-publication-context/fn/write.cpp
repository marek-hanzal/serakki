#include "skb3-publication-context/fn/write.hpp"
#include "skb3/service/writer.hpp"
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
    writer.varint(sequence);
    writer.varint(runtime.identity_cursor());
    writer.u8(presentation.has_board_facts() ? 1U : 0U);
    writer.varint(runtime.time().milliseconds);
    writer.varint(runtime.current_space());
    writer.varint(definition);
    writer.opt_varint(runtime.playlist_uid() ? std::optional<std::uint64_t>{runtime.playlist_uid()} : std::nullopt);
    writer.varint(presentation.epoch());
    const auto watch = presentation.watch_id();
    const auto &subject = presentation.watched_subject();
    writer.opt_varint(watch);
    writer.opt_varint((watch && !subject.removed) ? std::optional{subject.item_id} : std::nullopt);
    writer.varint(static_cast<std::uint64_t>(runtime.items().count()));
    writer.varint(static_cast<std::uint64_t>(runtime.jobs().count()));
    writer.varint(static_cast<std::uint64_t>(runtime.spaces().count()));
}

}
