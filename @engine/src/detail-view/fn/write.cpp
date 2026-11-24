#include "detail-view/fn/write.hpp"
#include "artwork/fn/material.hpp"
#include "board-location/fn/write.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/write.hpp"
#include "condition/schema/result.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/fn/write.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "detail-subject/schema/subject.hpp"
#include "detail-view/fn/build.hpp"
#include "detail-view/schema/line.hpp"
#include "detail-view/schema/view.hpp"
#include "detail-view/schema/work.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/schedule.hpp"
#include "job/fn/status.hpp"
#include "job/schema/jobs.hpp"
#include "production-input/schema/availability.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"
#include "slot/schema/slot.hpp"
#include "vector/fn/view.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki::detail::view::skb3 {

    namespace wire = serakki::skb3;

    namespace {

        void write_line(serakki::skb3::Writer &writer, const serakki::detail::view::Line &line) {
            wire::writer::varint(writer, line.recipe_uid);
            const std::uint8_t fl = static_cast<std::uint8_t>(
                (line.controllable ? 1U : 0U) | (line.material_ready ? 2U : 0U) | (line.play_ready ? 4U : 0U) |
                (line.can_cancel ? 8U : 0U) | (line.blocking_hint ? 16U : 0U)
            );
            wire::writer::u8(writer, fl);
            wire::writer::varint(writer, line.runtime_ms);
            if (line.work) {
                serakki::job::skb3::status(writer, line.work->remaining_ms, line.enabled);
                wire::writer::varint(writer, line.work->id);
                wire::writer::varint(writer, line.work->remaining_ms);
                wire::writer::varint(writer, line.work->duration_ms);
            } else {
                wire::writer::u8(writer, 0);
            }
            wire::writer::varint(writer, line.input_count);
            for (std::size_t i = 0; i < line.input_count; ++i) {
                wire::writer::varint(writer, i);
                if (line.paid) {
                    wire::writer::u8(writer, 1);
                } else if (line.readiness) {
                    wire::writer::u8(writer, 2);
                    wire::writer::varint(writer, (*line.readiness)[i].available);
                    wire::writer::boolean(writer, (*line.readiness)[i].ready);
                } else {
                    wire::writer::u8(writer, 0);
                }
            }
            if (line.blocking_hint) {
                serakki::condition::skb3::write(writer, *line.blocking_hint);
            }
        }

    } // namespace

    void write(
        serakki::skb3::Writer &writer,
        serakki::session::Session &session,
        std::uint64_t watch_id,
        const serakki::detail::subject::Subject &subject,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const auto view = serakki::detail::view::build(session, subject, conditions, inputs);
        if (!view) {
            wire::writer::varint(writer, watch_id);
            wire::writer::u8(writer, 0);
            return;
        }
        using serakki::slot::kNoSlot;
        const auto live = view->live_slot;
        const auto id = view->item;
        const auto def_uid = view->definition;
        const auto active_job = view->active_job;
        const auto &states = view->lines;
        const auto *ret = subject.removed ? &*subject.removed : nullptr;
        const bool is_action = view->is_action;

        wire::writer::varint(writer, watch_id);
        wire::writer::u8(writer, live != kNoSlot ? 1U : 2U);
        wire::writer::varint(writer, id);
        wire::writer::varint(writer, def_uid);
        if (live != kNoSlot) {
            serakki::board::location::skb3::write(writer, session.items.locations[live]);
        } else {
            wire::writer::varint(writer, subject.removed_at);
        }

        wire::writer::varint(
            writer,
            live != kNoSlot ? serakki::artwork::material(session, live, conditions) : view->default_material
        );

        if (live != kNoSlot) {
            const auto counters = vector::view(session.items.counter_entries[live]);
            wire::writer::varint(writer, counters.size());
            for (const auto &counter : counters) {
                wire::writer::varint(writer, counter.uid);
                serakki::counter::state::skb3::write(writer, counter.state);
            }
        } else if (ret->counters) {
            wire::writer::varint(writer, ret->counters->size());
            for (const auto &counter : *ret->counters) {
                wire::writer::varint(writer, counter.uid);
                serakki::counter::state::skb3::write(writer, counter.state);
            }
        } else {
            wire::writer::varint(writer, 0);
        }

        const bool has_action = is_action && !states.empty();
        wire::writer::boolean(writer, has_action);
        if (has_action) {
            write_line(writer, states.front());
        }
        wire::writer::boolean(writer, live != kNoSlot && !active_job && view->can_make);
        if (is_action && !view->has_visible_line) {
            wire::writer::varint(writer, 0);
        } else {
            wire::writer::varint(writer, states.size());
            for (const auto &s : states) {
                write_line(writer, s);
            }
        }
        wire::writer::boolean(writer, active_job.has_value());
        if (active_job) {
            const auto &jb = session.jobs.rows[*active_job];
            wire::writer::varint(writer, jb.id);
            wire::writer::varint(
                writer,
                serakki::job::remaining(session.jobs, session.header.job_timeline_ms, *active_job)
            );
            wire::writer::varint(writer, jb.duration_ms);
        }
    }

} // namespace serakki::detail::view::skb3
