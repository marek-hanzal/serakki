#include "session-state/fn/write.hpp"

#include "atmosphere-state/fn/write.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "board-location/fn/write.hpp"
#include "clock/schema/clock.hpp"
#include "config/schema/config.hpp"
#include "identity/schema/identity.hpp"
#include "integer/constant/max_safe.hpp"
#include "item-state/fn/write.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/fn/write.hpp"
#include "job/schema/jobs.hpp"
#include "session-state/schema/issue.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::session::state::skb3 {

    namespace wire = serakki::skb3;

    using serakki::integer::kMaxSafe;
    using serakki::slot::Slot;

    namespace {

        std::uint8_t schedule_reason_code(ScheduleIssue::Reason reason) noexcept {
            switch (reason) {
            case ScheduleIssue::Reason::unexpected:
                return 0;
            case ScheduleIssue::Reason::missing:
                return 1;
            case ScheduleIssue::Reason::invalid_phase:
                return 2;
            }
            std::unreachable();
        }

    } // namespace

    void write(serakki::skb3::Writer &writer, const serakki::session::Session &session, bool include_hold) {
        const std::uint8_t flags = static_cast<std::uint8_t>(
            (session.header.previous_space ? 1U : 0U) | (session.header.playlist_uid ? 2U : 0U) |
            (session.header.has_atmosphere_map ? 4U : 0U)
        );
        wire::writer::u8(writer, flags);
        wire::writer::varint(writer, session.header.time.milliseconds);
        wire::writer::varint(writer, session.header.current_space);
        if (session.header.previous_space) {
            wire::writer::varint(writer, session.header.previous_space);
        }
        if (session.header.playlist_uid) {
            wire::writer::varint(writer, session.header.playlist_uid);
        }

        const auto &spaces = session.spaces;
        wire::writer::varint(writer, spaces.live_count);
        for (Slot space_slot = spaces.head; space_slot != slot::kNoSlot;
             space_slot = spaces.rows[space_slot].next_space) {
            const auto &space = spaces.rows[space_slot];
            wire::writer::varint(writer, space.id);
            wire::writer::varint(writer, space.owner_id);
            wire::writer::varint(writer, space.creating_def);
            wire::writer::varint(writer, session.config->spaces.entries[space.active_def].uid);
        }

        const auto &items = session.items;
        wire::writer::varint(writer, items.live_count);
        for (Slot item_slot = items.head; item_slot != slot::kNoSlot; item_slot = items.next_in_order[item_slot]) {
            serakki::item::state::skb3::write(writer, session, item_slot, include_hold);
        }

        const auto &jobs = session.jobs;
        wire::writer::varint(writer, jobs.live_count);
        for (Slot job_slot = jobs.head; job_slot != slot::kNoSlot; job_slot = jobs.rows[job_slot].next) {
            serakki::job::state::skb3::write(writer, session, job_slot);
        }

        if (session.header.has_atmosphere_map) {
            std::size_t override_count = 0;
            for (Slot space_slot = spaces.atmosphere_head; space_slot != slot::kNoSlot;
                 space_slot = spaces.rows[space_slot].atmosphere_next) {
                ++override_count;
            }
            wire::writer::varint(writer, override_count);
            for (Slot space_slot = spaces.atmosphere_head; space_slot != slot::kNoSlot;
                 space_slot = spaces.rows[space_slot].atmosphere_next) {
                const auto &space = spaces.rows[space_slot];
                const auto &atmosphere = space.atmosphere;
                wire::writer::varint(writer, space.id);
                wire::writer::varint(writer, session.config->atmospheres.entries[atmosphere.target_idx].uid);
                const bool has_transition = atmosphere.from_uid != 0;
                wire::writer::boolean(writer, has_transition);
                if (has_transition) {
                    serakki::atmosphere::state::skb3::write(
                        writer,
                        {atmosphere.from_uid, atmosphere.duration_ms, atmosphere.elapsed_ms}
                    );
                }
            }
        }
    }

    void write(serakki::skb3::Writer &writer, const Issue &issue) {
        std::visit(
            [&](const auto &entry) {
                using IssueType = std::decay_t<decltype(entry)>;
                if constexpr (std::is_same_v<IssueType, CounterIssue>) {
                    wire::writer::u8(writer, 0);
                    wire::writer::varint(writer, entry.item);
                    wire::writer::varint(writer, entry.counter);
                    wire::writer::boolean(writer, entry.known);
                } else if constexpr (std::is_same_v<IssueType, ScheduleIssue>) {
                    wire::writer::u8(writer, 1);
                    wire::writer::varint(writer, entry.item);
                    wire::writer::u8(writer, schedule_reason_code(entry.reason));
                } else if constexpr (std::is_same_v<IssueType, AtmosphereIssue>) {
                    wire::writer::u8(writer, 2);
                    wire::writer::varint(writer, entry.space);
                } else if constexpr (std::is_same_v<IssueType, PlaylistIssue>) {
                    wire::writer::u8(writer, 3);
                    wire::writer::varint(writer, entry.playlist);
                } else if constexpr (std::is_same_v<IssueType, JobReferenceIssue>) {
                    if (entry.recipe) {
                        wire::writer::u8(writer, 5);
                        wire::writer::varint(writer, entry.job);
                        wire::writer::varint(writer, entry.owner);
                        wire::writer::varint(writer, *entry.recipe);
                    } else {
                        wire::writer::u8(writer, 4);
                        wire::writer::varint(writer, entry.job);
                        wire::writer::varint(writer, entry.owner);
                    }
                } else if constexpr (std::is_same_v<IssueType, JobTimeIssue>) {
                    wire::writer::u8(writer, 6);
                    wire::writer::varint(writer, entry.job);
                    wire::writer::varint(writer, entry.duration_ms);
                    wire::writer::varint(writer, entry.remaining_ms);
                    wire::writer::u8(writer, entry.duration_ms > kMaxSafe ? 0U : 1U);
                } else if constexpr (std::is_same_v<IssueType, LocationIssue>) {
                    wire::writer::u8(writer, 7);
                    wire::writer::varint(writer, entry.item);
                    serakki::board::location::skb3::write(writer, entry.location);
                } else if constexpr (std::is_same_v<IssueType, OccupiedLocationIssue>) {
                    wire::writer::u8(writer, 8);
                    wire::writer::varint(writer, entry.items.size());
                    for (serakki::identity::Identity item_id : entry.items) {
                        wire::writer::varint(writer, item_id);
                    }
                    serakki::board::location::skb3::write(writer, entry.location);
                }
            },
            issue
        );
    }

} // namespace serakki::session::state::skb3
