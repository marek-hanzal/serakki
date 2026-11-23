#include "presentation/fn/context.hpp"

#include "config/schema/config.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"
#include "presentation/schema/state.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"
#include "detail-subject/schema/subject.hpp"
#include "item-state/schema/item_state.hpp"
#include "skb3-writer/fn/write.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::presentation::skb3 {

namespace wire = serakki::skb3;

void context(
    serakki::skb3::Writer &writer,
    const serakki::runtime::Runtime &runtime,
    const serakki::presentation::State &presentation,
    std::uint64_t sequence
) {
    serakki::uid::Uid definition = 0;
    const auto space = serakki::space::find(runtime.spaces(), runtime.current_space());
    if (space != neon::kNoSlot) {
        definition = runtime.config().spaces.entries[runtime.spaces().rows[space].active_def].uid;
    }
    wire::writer::varint(writer, sequence);
    wire::writer::varint(writer, runtime.identity_cursor());
    wire::writer::u8(writer, presentation.observation && !presentation.facts.empty() ? 1U : 0U);
    wire::writer::varint(writer, runtime.time().milliseconds);
    wire::writer::varint(writer, runtime.current_space());
    wire::writer::varint(writer, definition);
    wire::writer::optional_varint(writer, runtime.playlist_uid() ? std::optional<std::uint64_t>{runtime.playlist_uid()} : std::nullopt);
    wire::writer::varint(writer, presentation.epoch);
    const auto watch = presentation.watch;
    const auto &subject = presentation.subject;
    wire::writer::optional_varint(writer, watch);
    wire::writer::optional_varint(writer, (watch && !subject.removed) ? std::optional{subject.item_id} : std::nullopt);
    wire::writer::varint(writer, static_cast<std::uint64_t>(runtime.items().count()));
    wire::writer::varint(writer, static_cast<std::uint64_t>(runtime.jobs().live_count));
    wire::writer::varint(writer, static_cast<std::uint64_t>(runtime.spaces().live_count));
}

}
