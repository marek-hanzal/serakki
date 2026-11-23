#include "skb3-failure/fn/write.hpp"

#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "error/failure.hpp"
#include "error/world_issue.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <string>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::skb3::failure {

using neon::AtmosphereIssue;
using neon::CounterIssue;
using neon::FailureRef;
using neon::InteractionFailureDetail;
using neon::JobReferenceIssue;
using neon::JobTimeIssue;
using neon::LocationIssue;
using neon::OccupiedLocationIssue;
using neon::PlaylistIssue;
using neon::ScheduleIssue;
using neon::ScheduleIssueReason;
using neon::SingleJobRef;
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
void write_issue(Writer &writer, const WorldIssue &issue) {
    std::visit(
        [&](const auto &entry) {
            using IssueType = std::decay_t<decltype(entry)>;
            if constexpr (std::is_same_v<IssueType, CounterIssue>) {
                writer::u8(writer, 0);
                writer::varint(writer, entry.item);
                writer::varint(writer, entry.counter);
                writer::boolean(writer, entry.known);
            } else if constexpr (std::is_same_v<IssueType, ScheduleIssue>) {
                writer::u8(writer, 1);
                writer::varint(writer, entry.item);
                writer::u8(writer, schedule_reason_code(entry.reason));
            } else if constexpr (std::is_same_v<IssueType, AtmosphereIssue>) {
                writer::u8(writer, 2);
                writer::varint(writer, entry.space);
            } else if constexpr (std::is_same_v<IssueType, PlaylistIssue>) {
                writer::u8(writer, 3);
                writer::varint(writer, entry.playlist);
            } else if constexpr (std::is_same_v<IssueType, JobReferenceIssue>) {
                if (entry.recipe) {
                    writer::u8(writer, 5);
                    writer::varint(writer, entry.job);
                    writer::varint(writer, entry.owner);
                    writer::varint(writer, *entry.recipe);
                } else {
                    writer::u8(writer, 4);
                    writer::varint(writer, entry.job);
                    writer::varint(writer, entry.owner);
                }
            } else if constexpr (std::is_same_v<IssueType, JobTimeIssue>) {
                writer::u8(writer, 6);
                writer::varint(writer, entry.job);
                writer::varint(writer, entry.duration);
                writer::varint(writer, entry.remaining);
                writer::u8(writer, entry.duration > kMaxSafeInt ? 0U : 1U);
            } else if constexpr (std::is_same_v<IssueType, LocationIssue>) {
                writer::u8(writer, 7);
                writer::varint(writer, entry.item);
                location::write(writer, entry.location);
            } else if constexpr (std::is_same_v<IssueType, OccupiedLocationIssue>) {
                writer::u8(writer, 8);
                writer::varint(writer, entry.items.size());
                for (serakki::identity::Identity item_id : entry.items) writer::varint(writer, item_id);
                location::write(writer, entry.location);
            }
        },
        issue
    );
}

} // namespace

void write(Writer &writer, const neon::Failure &failure) {
    const auto code = static_cast<std::uint32_t>(failure.wire_code());
    if (const auto *references = std::get_if<std::vector<FailureRef>>(&failure.payload());
        references && !references->empty()) {
        writer::u8(writer, 1);
        writer::varint(writer, code);
        writer::varint(writer, references->size());
        for (const auto &reference : *references) {
            writer::u8(writer, static_cast<std::uint8_t>(reference.field));
            std::visit(
                [&](const auto &value) {
                    using ReferenceValue = std::decay_t<decltype(value)>;
                    if constexpr (std::is_same_v<ReferenceValue, SingleJobRef>) {
                        writer::varint(writer, value.id);
                    } else if constexpr (std::is_same_v<ReferenceValue, std::string>) {
                        writer::text(writer, value);
                    } else {
                        writer::varint(writer, value);
                    }
                },
                reference.value
            );
        }
    } else if (const auto *interaction = std::get_if<InteractionFailureDetail>(&failure.payload())) {
        writer::u8(writer, 2);
        writer::varint(writer, code);
        writer::varint(writer, interaction->rule_uid);
        writer::u8(writer, interaction->receiver ? 1U : 0U);
        if (interaction->changed_item) {
            writer::u8(writer, 0);
            writer::varint(writer, interaction->changed_item);
        } else {
            writer::u8(writer, 1);
            const auto &condition = interaction->condition;
            const std::uint8_t flags = static_cast<std::uint8_t>(
                (condition.active ? 1U : 0U) | (condition.has_hint ? 2U : 0U) | (condition.condition_uid ? 4U : 0U) |
                (condition.witness.group_uid ? 8U : 0U) | (condition.witness.rule_index != kNoDef ? 16U : 0U)
            );
            writer::u8(writer, flags);
            if (condition.condition_uid) writer::varint(writer, condition.condition_uid);
            if (condition.witness.group_uid) writer::varint(writer, condition.witness.group_uid);
            if (condition.witness.rule_index != kNoDef) writer::varint(writer, condition.witness.rule_index);
        }
    } else if (const auto *issues = std::get_if<std::vector<WorldIssue>>(&failure.payload())) {
        writer::u8(writer, 3);
        writer::varint(writer, code);
        writer::varint(writer, issues->size());
        for (const auto &issue : *issues) write_issue(writer, issue);
    } else {
        writer::u8(writer, 0);
        writer::varint(writer, code);
    }
}

}
