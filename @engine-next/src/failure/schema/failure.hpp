#pragma once

#include "identity/schema/identity.hpp"
#include "wire/fn/typescript.hpp"
#include "identity/schema/location.hpp"

#include <boost/describe.hpp>
#include <optional>
#include <string>
#include <variant>
#include <vector>

// A refused request as the host sees it. The numeric code families are the
// public error contract (`EngineErrorCode`); `fields` name the identities and
// definitions that decided the refusal. Human text belongs to the presenter.
namespace serakki::inline next {
    struct FailureFields {
        std::optional<Identity> item_id;
        std::optional<Uid> item_uid;
        std::optional<std::uint64_t> item_count;
        std::optional<Identity> entity_id, owner_item_id;
        std::optional<Uid> production_uid;
        std::optional<std::uint64_t> input_index;
        std::optional<Identity> space;
        std::optional<Uid> space_uid, atmosphere_uid, phase_uid, counter_uid, group_uid, definitions_uid,
            condition_uid, rule_set_uid;
        std::optional<std::uint64_t> rule_index;
        std::optional<std::string> reason;
        std::optional<std::vector<Identity>> job_ids;
    };
    BOOST_DESCRIBE_STRUCT(
        FailureFields,
        (),
        (item_id, item_uid, item_count, entity_id, owner_item_id, production_uid, input_index, space, space_uid,
         atmosphere_uid, phase_uid, counter_uid, group_uid, definitions_uid, condition_uid, rule_set_uid, rule_index,
         reason, job_ids)
    )

    struct ReferencedFailure {
        static constexpr std::string_view variant_when = "v.fields !== undefined";
        std::uint32_t code = 0;
        FailureFields fields;
    };
    BOOST_DESCRIBE_STRUCT(ReferencedFailure, (), (code, fields))

    struct SubjectChanged {
        static constexpr std::string_view variant_key = "reason", variant_tag = "subject-changed";
        Identity item_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(SubjectChanged, (), (item_id))
    struct ConditionWitness {
        bool active = false, has_hint = false;
        std::optional<Uid> condition_uid, rule_set_uid;
        std::optional<std::uint64_t> rule_index;
    };
    BOOST_DESCRIBE_STRUCT(ConditionWitness, (), (active, has_hint, condition_uid, rule_set_uid, rule_index))
    struct AvailabilityUnmet {
        static constexpr std::string_view variant_key = "reason", variant_tag = "availability-unmet";
        ConditionWitness condition;
    };
    BOOST_DESCRIBE_STRUCT(AvailabilityUnmet, (), (condition))
    enum class InteractionBranchSide : std::uint8_t { target, dragged };
    BOOST_DESCRIBE_ENUM(InteractionBranchSide, target, dragged)
    struct InteractionFailure {
        static constexpr std::string_view variant_when = "v.interactionUid !== undefined";
        std::uint32_t code = 0;
        Uid interaction_uid = 0;
        InteractionBranchSide branch = InteractionBranchSide::target;
        std::variant<SubjectChanged, AvailabilityUnmet> detail;
    };
    BOOST_DESCRIBE_STRUCT(InteractionFailure, (), (code, interaction_uid, branch, detail))

    // World admission issues of a refused checkpoint.
    enum class CounterIssueReason : std::uint8_t { invalid, unexpected };
    BOOST_DESCRIBE_ENUM(CounterIssueReason, invalid, unexpected)
    enum class ScheduleIssueReason : std::uint8_t { unexpected_state, missing_state, invalid_phase };
    BOOST_DESCRIBE_ENUM(ScheduleIssueReason, unexpected_state, missing_state, invalid_phase)
    enum class JobTimeIssueReason : std::uint8_t { invalid_duration, remaining_exceeds_duration };
    BOOST_DESCRIBE_ENUM(JobTimeIssueReason, invalid_duration, remaining_exceeds_duration)
    struct CounterIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:counter";
        Identity item_id = 0;
        Uid counter_uid = 0;
        CounterIssueReason reason = CounterIssueReason::invalid;
    };
    BOOST_DESCRIBE_STRUCT(CounterIssue, (), (item_id, counter_uid, reason))
    struct ScheduleIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:schedule";
        Identity item_id = 0;
        ScheduleIssueReason reason = ScheduleIssueReason::unexpected_state;
    };
    BOOST_DESCRIBE_STRUCT(ScheduleIssue, (), (item_id, reason))
    struct AtmosphereIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "atmosphere:state";
        Identity space = 0;
    };
    BOOST_DESCRIBE_STRUCT(AtmosphereIssue, (), (space))
    struct PlaylistIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "music:playlist-missing";
        Uid playlist_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(PlaylistIssue, (), (playlist_uid))
    struct JobOwnerIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "job:owner-missing";
        Identity job_id = 0, owner_item_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(JobOwnerIssue, (), (job_id, owner_item_id))
    struct JobLineIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "job:line-missing";
        Identity job_id = 0, owner_item_id = 0;
        Uid production_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(JobLineIssue, (), (job_id, owner_item_id, production_uid))
    struct JobTimeIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "job:time-invalid";
        Identity job_id = 0;
        double duration_ms = 0, remaining_ms = 0;
        JobTimeIssueReason reason = JobTimeIssueReason::invalid_duration;
    };
    BOOST_DESCRIBE_STRUCT(JobTimeIssue, (), (job_id, duration_ms, remaining_ms, reason))
    struct LocationUnavailableIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "location:unavailable";
        Identity item_id = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(LocationUnavailableIssue, (), (item_id, location))
    struct LocationOccupiedIssue {
        static constexpr std::string_view variant_key = "type", variant_tag = "location:occupied";
        std::vector<Identity> item_ids;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(LocationOccupiedIssue, (), (item_ids, location))
    using WorldIssue = std::variant<
        CounterIssue,
        ScheduleIssue,
        AtmosphereIssue,
        PlaylistIssue,
        JobOwnerIssue,
        JobLineIssue,
        JobTimeIssue,
        LocationUnavailableIssue,
        LocationOccupiedIssue>;
    struct IssueList {
        std::vector<WorldIssue> issues;
    };
    BOOST_DESCRIBE_STRUCT(IssueList, (), (issues))
    struct IssuesFailure {
        static constexpr std::string_view variant_when = "v.result !== undefined";
        std::uint32_t code = 0;
        IssueList result;
    };
    BOOST_DESCRIBE_STRUCT(IssuesFailure, (), (code, result))

    struct BareFailure {
        static constexpr std::string_view variant_when = "true";
        std::uint32_t code = 0;
    };
    BOOST_DESCRIBE_STRUCT(BareFailure, (), (code))

    using Failure = std::variant<ReferencedFailure, InteractionFailure, IssuesFailure, BareFailure>;
} // namespace serakki::inline next

namespace serakki::inline next {
    template <> inline constexpr bool text_enum<InteractionBranchSide> = true;
    template <> inline constexpr bool text_enum<CounterIssueReason> = true;
    template <> inline constexpr bool text_enum<ScheduleIssueReason> = true;
    template <> inline constexpr bool text_enum<JobTimeIssueReason> = true;
} // namespace serakki::inline next
