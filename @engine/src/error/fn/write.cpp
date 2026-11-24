#include "error/fn/write.hpp"

#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/interaction_failure_detail.hpp"
#include "error/world_issue.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "board-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <string>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::error {
struct SingleJobRef;
}

namespace serakki::error::skb3 {

namespace wire = serakki::skb3;

using neon::AtmosphereIssue;
using neon::CounterIssue;
using neon::JobReferenceIssue;
using neon::JobTimeIssue;
using neon::LocationIssue;
using neon::OccupiedLocationIssue;
using neon::PlaylistIssue;
using neon::ScheduleIssue;
using neon::ScheduleIssueReason;
using neon::WorldIssue;
using neon::kMaxSafeInt;
using neon::kNoDef;

namespace {

std::uint8_t schedule_reason_code(ScheduleIssueReason reason) noexcept {
    switch (reason) {
    case ScheduleIssueReason::unexpected: return 0;
    case ScheduleIssueReason::missing: return 1;
    case ScheduleIssueReason::invalid_phase: return 2;
    }
    std::unreachable();
}

/*
 * Appends one issue from a runtime validation failure. The enclosing
 * Failure supplies the shared code and the number of issues.
 */
void write_issue(serakki::skb3::Writer &writer, const WorldIssue &issue) {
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
                wire::writer::varint(writer, entry.duration);
                wire::writer::varint(writer, entry.remaining);
                wire::writer::u8(writer, entry.duration > kMaxSafeInt ? 0U : 1U);
            } else if constexpr (std::is_same_v<IssueType, LocationIssue>) {
                wire::writer::u8(writer, 7);
                wire::writer::varint(writer, entry.item);
                serakki::board::location::skb3::write(writer, entry.location);
            } else if constexpr (std::is_same_v<IssueType, OccupiedLocationIssue>) {
                wire::writer::u8(writer, 8);
                wire::writer::varint(writer, entry.items.size());
                for (serakki::identity::Identity item_id : entry.items) wire::writer::varint(writer, item_id);
                serakki::board::location::skb3::write(writer, entry.location);
            }
        },
        issue
    );
}

} // namespace

void write(serakki::skb3::Writer &writer, const serakki::error::Failure &failure) {
    const auto code = static_cast<std::uint32_t>(failure.code);
    if (const auto *references = std::get_if<std::vector<FailureRef>>(&failure.payload);
        references && !references->empty()) {
        wire::writer::u8(writer, 1);
        wire::writer::varint(writer, code);
        wire::writer::varint(writer, references->size());
        for (const auto &reference : *references) {
            wire::writer::u8(writer, static_cast<std::uint8_t>(reference.field));
            std::visit(
                [&](const auto &value) {
                    using ReferenceValue = std::decay_t<decltype(value)>;
                    if constexpr (std::is_same_v<ReferenceValue, SingleJobRef>) {
                        wire::writer::varint(writer, value.id);
                    } else if constexpr (std::is_same_v<ReferenceValue, std::string>) {
                        wire::writer::text(writer, value);
                    } else {
                        wire::writer::varint(writer, value);
                    }
                },
                reference.value
            );
        }
    } else if (const auto *interaction = std::get_if<InteractionFailureDetail>(&failure.payload)) {
        wire::writer::u8(writer, 2);
        wire::writer::varint(writer, code);
        wire::writer::varint(writer, interaction->rule_uid);
        wire::writer::u8(writer, interaction->receiver ? 1U : 0U);
        if (interaction->changed_item) {
            wire::writer::u8(writer, 0);
            wire::writer::varint(writer, interaction->changed_item);
        } else {
            wire::writer::u8(writer, 1);
            const auto &condition = interaction->condition;
            const std::uint8_t flags = static_cast<std::uint8_t>(
                (condition.active ? 1U : 0U) | (condition.has_hint ? 2U : 0U) | (condition.condition_uid ? 4U : 0U) |
                (condition.witness.group_uid ? 8U : 0U) | (condition.witness.rule_index != kNoDef ? 16U : 0U)
            );
            wire::writer::u8(writer, flags);
            if (condition.condition_uid) wire::writer::varint(writer, condition.condition_uid);
            if (condition.witness.group_uid) wire::writer::varint(writer, condition.witness.group_uid);
            if (condition.witness.rule_index != kNoDef) wire::writer::varint(writer, condition.witness.rule_index);
        }
    } else if (const auto *issues = std::get_if<std::vector<WorldIssue>>(&failure.payload)) {
        wire::writer::u8(writer, 3);
        wire::writer::varint(writer, code);
        wire::writer::varint(writer, issues->size());
        for (const auto &issue : *issues) write_issue(writer, issue);
    } else {
        wire::writer::u8(writer, 0);
        wire::writer::varint(writer, code);
    }
}

}
