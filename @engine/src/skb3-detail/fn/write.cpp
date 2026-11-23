#include "skb3-detail/fn/write.hpp"

#include "artwork/fn/material.hpp"
#include "detail-view/fn/build.hpp"
#include "detail-subject/schema/subject.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "detail-view/schema/line.hpp"
#include "detail-view/schema/view.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-counter/fn/write.hpp"
#include "skb3-job-status/fn/write.hpp"
#include "skb3-witness/fn/write.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "detail-view/schema/work.hpp"
#include "condition/schema/result.hpp"
#include "production-input/schema/availability.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>
#include <span>

namespace serakki::skb3::detail {
namespace {

void write_line(Writer &writer, const serakki::detail::view::Line &line) {
    writer::varint(writer, line.recipe_uid);
    const std::uint8_t fl = static_cast<std::uint8_t>(
        (line.controllable ? 1U : 0U) | (line.material_ready ? 2U : 0U) | (line.play_ready ? 4U : 0U) |
        (line.can_cancel ? 8U : 0U) | (line.blocking_hint ? 16U : 0U)
    );
    writer::u8(writer, fl);
    writer::varint(writer, line.runtime_ms);
    if (line.work) {
        serakki::skb3::job::status::write(writer, line.work->remaining_ms, line.enabled);
        writer::varint(writer, line.work->id);
        writer::varint(writer, line.work->remaining_ms);
        writer::varint(writer, line.work->duration_ms);
    } else {
        writer::u8(writer, 0);
    }
    writer::varint(writer, line.input_count);
    for (std::size_t i = 0; i < line.input_count; ++i) {
        writer::varint(writer, i);
        if (line.paid) {
            writer::u8(writer, 1);
        } else if (line.readiness) {
            writer::u8(writer, 2);
            writer::varint(writer, (*line.readiness)[i].available);
            writer::boolean(writer, (*line.readiness)[i].ready);
        } else {
            writer::u8(writer, 0);
        }
    }
    if (line.blocking_hint) serakki::skb3::witness::write(writer, *line.blocking_hint);
}

} // namespace

void write(
    Writer &writer,
    serakki::runtime::Runtime &world,
    std::uint64_t watch_id,
    const serakki::detail::subject::Subject &subject,
    serakki::condition::Scratch &conditions,
    serakki::production::input::Scratch &inputs
) {
    const auto view = serakki::detail::view::build(world, subject, conditions, inputs);
    if (!view) {
        writer::varint(writer, watch_id);
        writer::u8(writer, 0);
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

    writer::varint(writer, watch_id);
    writer::u8(writer, live != kNoSlot ? 1U : 2U);
    writer::varint(writer, id);
    writer::varint(writer, def_uid);
    if (live != kNoSlot)
        location::write(writer, world.items().location(live));
    else
        writer::varint(writer, subject.removed_at);

    writer::varint(
        writer, live != kNoSlot ? serakki::artwork::material(world, live, conditions) : view->default_material
    );

    if (live != kNoSlot) {
        const auto counters = world.items().counters(live);
        writer::varint(writer, counters.size());
        for (const auto &counter : counters) {
            writer::varint(writer, counter.uid);
            serakki::skb3::counter::write(writer, counter.state);
        }
    } else if (ret->counters) {
        writer::varint(writer, ret->counters->size());
        for (const auto &counter : *ret->counters) {
            writer::varint(writer, counter.uid);
            serakki::skb3::counter::write(writer, counter.state);
        }
    } else {
        writer::varint(writer, 0);
    }

    const bool has_action = is_action && !states.empty();
    writer::boolean(writer, has_action);
    if (has_action) write_line(writer, states.front());
    writer::boolean(writer, live != kNoSlot && !active_job && view->can_make);
    if (is_action && !view->has_visible_line) {
        writer::varint(writer, 0);
    } else {
        writer::varint(writer, states.size());
        for (const auto &s : states) write_line(writer, s);
    }
    writer::boolean(writer, active_job.has_value());
    if (active_job) {
        const auto &jb = world.jobs()[*active_job];
        writer::varint(writer, jb.id);
        writer::varint(writer, world.job_remaining_ms(*active_job));
        writer::varint(writer, jb.duration_ms);
    }
}

}
