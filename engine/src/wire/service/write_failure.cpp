#include "wire/service/binary_reply.hpp"

#include "game_error/error/failure.hpp"

namespace serakki {
    namespace {
        std::string_view name(FailureField key) {
            switch (key) {
            case FailureField::item_id:
                return "itemId";
            case FailureField::item_uid:
                return "itemUid";
            case FailureField::item_count:
                return "itemCount";
            case FailureField::entity_id:
                return "entityId";
            case FailureField::owner_item_id:
                return "ownerItemId";
            case FailureField::production_uid:
                return "productionUid";
            case FailureField::input_index:
                return "inputIndex";
            case FailureField::space:
                return "space";
            case FailureField::space_uid:
                return "spaceUid";
            case FailureField::atmosphere_uid:
                return "atmosphereUid";
            case FailureField::phase_uid:
                return "phaseUid";
            case FailureField::counter_uid:
                return "counterUid";
            case FailureField::group_uid:
                return "groupUid";
            case FailureField::definitions_uid:
                return "definitionsUid";
            case FailureField::condition_uid:
                return "conditionUid";
            case FailureField::ruleset_uid:
                return "ruleSetUid";
            case FailureField::rule_index:
                return "ruleIndex";
            case FailureField::reason:
                return "reason";
            case FailureField::job_ids:
                return "jobIds";
            }
            std::unreachable();
        }

        std::string_view schedule_reason(ScheduleIssueReason reason) {
            switch (reason) {
            case ScheduleIssueReason::unexpected:
                return "unexpected-state";
            case ScheduleIssueReason::missing:
                return "missing-state";
            case ScheduleIssueReason::invalid_phase:
                return "invalid-phase";
            }
            std::unreachable();
        }

        void issue(BinaryReplyWriter &output, const WorldIssue &value) {
            std::visit(
                [&](const auto &entry) {
                    using T = std::decay_t<decltype(entry)>;
                    if constexpr (std::is_same_v<T, CounterIssue>) {
                        output.object(4);
                        output.field("type", "item:counter");
                        output.field("itemId", entry.item);
                        output.field("counterUid", entry.counter);
                        output.field("reason", entry.known ? "invalid" : "unexpected");
                    } else if constexpr (std::is_same_v<T, ScheduleIssue>) {
                        output.object(3);
                        output.field("type", "item:schedule");
                        output.field("itemId", entry.item);
                        output.field("reason", schedule_reason(entry.reason));
                    } else if constexpr (std::is_same_v<T, AtmosphereIssue>) {
                        output.object(2);
                        output.field("type", "atmosphere:state");
                        output.field("space", entry.space);
                    } else if constexpr (std::is_same_v<T, PlaylistIssue>) {
                        output.object(2);
                        output.field("type", "music:playlist-missing");
                        output.field("playlistUid", entry.playlist);
                    } else if constexpr (std::is_same_v<T, JobReferenceIssue>) {
                        output.object(entry.recipe ? 4 : 3);
                        output.field(
                            "type",
                            entry.recipe ? "job:line-missing" : "job:owner-missing"
                        );
                        output.field("jobId", entry.job);
                        output.field("ownerItemId", entry.owner);
                        if (entry.recipe)
                            output.field("productionUid", *entry.recipe);
                    } else if constexpr (std::is_same_v<T, JobTimeIssue>) {
                        output.object(5);
                        output.field("type", "job:time-invalid");
                        output.field("jobId", entry.job);
                        output.field("durationMs", entry.duration);
                        output.field("remainingMs", entry.remaining);
                        output.field(
                            "reason",
                            entry.duration > last_identity ? "invalid-duration"
                                                           : "remaining-exceeds-duration"
                        );
                    } else if constexpr (std::is_same_v<T, LocationIssue>) {
                        output.object(3);
                        output.field("type", "location:unavailable");
                        output.field("itemId", entry.item);
                        output.text("location");
                        output.value_location(entry.location);
                    } else if constexpr (std::is_same_v<T, OccupiedLocationIssue>) {
                        output.object(3);
                        output.field("type", "location:occupied");
                        output.text("itemIds");
                        output.array(entry.items.size());
                        for (auto id : entry.items)
                            output.integer_value(id);
                        output.text("location");
                        output.value_location(entry.location);
                    } else
                        static_assert(std::is_same_v<T, void>);
                },
                value
            );
        }
    } // namespace

    void BinaryReplyWriter::failure(const Failure &error) {
        if (const auto *references = std::get_if<std::vector<FailureReference>>(&error.data_)) {
            object(1 + references->size());
            field("code", error.wire_code());
            for (const auto &entry : *references) {
                const auto key = name(entry.field);
                std::visit(
                    [&](const auto &value) {
                        using T = std::decay_t<decltype(value)>;
                        if constexpr (std::is_same_v<T, SingleJobReference>) {
                            text(key);
                            array(1);
                            integer_value(value.id);
                        } else
                            field(key, value);
                    },
                    entry.value
                );
            }
        } else if (const auto *interaction = std::get_if<Failure::Interaction>(&error.data_)) {
            object(4);
            field("code", error.wire_code());
            field("interactionUid", interaction->rule);
            field("branch", interaction->receiver ? "target" : "dragged");
            text("detail");
            object(2);
            if (interaction->changed_item) {
                field("reason", "subject-changed");
                field("itemId", interaction->changed_item);
            } else {
                field("reason", "availability-unmet");
                text("condition");
                const auto &gate = interaction->condition;
                object(
                    2U + (gate.condition_uid ? 1U : 0U) + (gate.witness.group_uid ? 1U : 0U) +
                    (gate.witness.rule_index != missing_catalog_slot ? 1U : 0U)
                );
                field("active", gate.active);
                field("hasHint", gate.has_hint);
                if (gate.condition_uid)
                    field("conditionUid", gate.condition_uid);
                if (gate.witness.group_uid)
                    field("ruleSetUid", gate.witness.group_uid);
                if (gate.witness.rule_index != missing_catalog_slot)
                    field("ruleIndex", gate.witness.rule_index);
            }
        } else if (const auto *issues = std::get_if<std::vector<WorldIssue>>(&error.data_)) {
            object(2);
            field("code", error.wire_code());
            text("result");
            object(1);
            text("issues");
            array(issues->size());
            for (const auto &entry : *issues)
                issue(*this, entry);
        } else {
            object(1);
            field("code", error.wire_code());
        }
    }
} // namespace serakki
