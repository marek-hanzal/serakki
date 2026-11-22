#include "skb3-detail/fn/write.hpp"
#include "detail-subject/schema/subject.hpp"
#include "skb3/service/writer.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "detail-view/schema/line.hpp"
#include "detail-view/schema/view.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/types.hpp"
#include "projection/projection.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-counter/fn/write.hpp"
#include "skb3-job-status/fn/write.hpp"
#include "skb3-witness/fn/write.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "detail-view/schema/work.hpp"
#include "error/failure.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>
#include <span>

namespace serakki::skb3::detail {
namespace {

void write_line(Writer &writer, const serakki::detail::view::Line &line) {
    writer.varint(line.recipe_uid);
    const std::uint8_t fl = static_cast<std::uint8_t>(
        (line.controllable ? 1U : 0U) | (line.material_ready ? 2U : 0U) | (line.play_ready ? 4U : 0U) |
        (line.can_cancel ? 8U : 0U) | (line.blocking_hint ? 16U : 0U)
    );
    writer.u8(fl);
    writer.varint(line.runtime_ms);
    if (line.work) {
        serakki::skb3::job::status::write(writer, line.work->remaining_ms, line.enabled);
        writer.varint(line.work->id);
        writer.varint(line.work->remaining_ms);
        writer.varint(line.work->duration_ms);
    } else {
        writer.u8(0);
    }
    writer.varint(line.input_count);
    for (std::size_t i = 0; i < line.input_count; ++i) {
        writer.varint(i);
        if (line.paid) {
            writer.u8(1);
        } else if (line.readiness) {
            writer.u8(2);
            writer.varint((*line.readiness)[i].available);
            writer.bool_val((*line.readiness)[i].ready);
        } else {
            writer.u8(0);
        }
    }
    if (line.blocking_hint) serakki::skb3::witness::write(writer, *line.blocking_hint);
}

} // namespace

void write(
    Writer &writer,
    serakki::runtime::Runtime &world,
    neon::ProjectionService &projection,
    std::uint64_t watch_id,
    const serakki::detail::subject::Subject &subject
) {
    const auto view = projection.build_detail(world, subject);
    if (!view) {
        writer.varint(watch_id);
        writer.u8(0);
        return;
    }
    using neon::kNoSlot;
    const auto live = view->live_slot;
    const auto id = view->item;
    const auto def_uid = view->definition;
    const auto active_job = view->active_job;
    const auto &states = view->lines;
    const auto *ret = subject.removed ? &*subject.removed : nullptr;
    const bool is_action = view->is_action;

    writer.varint(watch_id);
    writer.u8(live != kNoSlot ? 1U : 2U);
    writer.varint(id);
    writer.varint(def_uid);
    if (live != kNoSlot)
        writer.write_loc(world.items().location(live));
    else
        writer.varint(subject.removed_at);

    writer.varint(live != kNoSlot ? projection.material_for(world, live) : view->default_material);

    if (live != kNoSlot) {
        const auto counters = world.items().counters(live);
        writer.varint(counters.size());
        for (const auto &counter : counters) {
            writer.varint(counter.uid);
            serakki::skb3::counter::write(writer, counter.state);
        }
    } else if (ret->counters) {
        writer.varint(ret->counters->size());
        for (const auto &counter : *ret->counters) {
            writer.varint(counter.uid);
            serakki::skb3::counter::write(writer, counter.state);
        }
    } else {
        writer.varint(0);
    }

    const bool has_action = is_action && !states.empty();
    writer.bool_val(has_action);
    if (has_action) write_line(writer, states.front());
    writer.bool_val(live != kNoSlot && !active_job && view->can_make);
    if (is_action && !view->has_visible_line) {
        writer.varint(0);
    } else {
        writer.varint(states.size());
        for (const auto &s : states) write_line(writer, s);
    }
    writer.bool_val(active_job.has_value());
    if (active_job) {
        const auto &jb = world.jobs()[*active_job];
        writer.varint(jb.id);
        writer.varint(world.job_remaining_ms(*active_job));
        writer.varint(jb.duration_ms);
    }
}

}
