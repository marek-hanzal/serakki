#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "failure/schema/failure.hpp"
#include "identity/schema/identity.hpp"
#include "receipt/schema/event.hpp"
#include "wire/type/nullable.hpp"
#include "identity/schema/location.hpp"
#include "apply/schema/activation.hpp"
#include "apply/schema/drop_result.hpp"
#include "tool/schema/relocation.hpp"
#include "presentation/schema/publication.hpp"
#include "view/schema/view.hpp"

#include <boost/describe.hpp>
#include <cstdint>
#include <variant>
#include <vector>

// Replies. A message starts with the SKB3 magic and its kind; command, query and
// control replies then carry the operation code they answer, so the host decodes
// the operation's exact layout.
namespace serakki::inline next::reply {
    enum class MessageKind : std::uint8_t {
        construct = 0,
        command = 1,
        query = 2,
        control = 3,
        snapshot = 4,
        inspection = 5,
        failure = 6,
    };
    BOOST_DESCRIBE_ENUM(MessageKind, construct, command, query, control, snapshot, inspection, failure)

    template <class Result> struct Accepted {
        static constexpr std::string_view variant_key = "kind", variant_tag = "ok";
        Result result;
        BOOST_DESCRIBE_CLASS(Accepted, (), (result), (), ())
    };
    struct Refused {
        static constexpr std::string_view variant_key = "kind", variant_tag = "error";
        Failure error;
    };
    BOOST_DESCRIBE_STRUCT(Refused, (), (error))

    // One command's settlement: committed facts and its result, or its refusal.
    template <class Result> struct CommandReply {
        std::uint64_t sequence = 0;
        Identity identity_cursor = 0;
        std::vector<Event> events;
        std::variant<Accepted<Result>, Refused> outcome;
        BOOST_DESCRIBE_CLASS(CommandReply, (), (sequence, identity_cursor, events, outcome), (), ())
    };


    // Drop results, discriminated by the numeric drop kind.

    // The reply of every product command, by operation code.
    using CommandReplies = std::tuple<
        std::pair<std::integral_constant<std::uint32_t, 1>, CommandReply<std::monostate>>,
        std::pair<std::integral_constant<std::uint32_t, 2>, CommandReply<bool>>,
        std::pair<std::integral_constant<std::uint32_t, 3>, CommandReply<CheatState>>,
        std::pair<std::integral_constant<std::uint32_t, 4>, CommandReply<std::monostate>>,
        std::pair<std::integral_constant<std::uint32_t, 5>, CommandReply<std::monostate>>,
        std::pair<std::integral_constant<std::uint32_t, 6>, CommandReply<StateItem>>,
        std::pair<std::integral_constant<std::uint32_t, 10>, CommandReply<std::monostate>>,
        std::pair<std::integral_constant<std::uint32_t, 11>, CommandReply<next::Relocation>>,
        std::pair<std::integral_constant<std::uint32_t, 12>, CommandReply<std::monostate>>,
        std::pair<std::integral_constant<std::uint32_t, 13>, CommandReply<JobState>>,
        std::pair<std::integral_constant<std::uint32_t, 15>, CommandReply<bool>>,
        std::pair<std::integral_constant<std::uint32_t, 16>, CommandReply<std::uint64_t>>,
        std::pair<std::integral_constant<std::uint32_t, 19>, CommandReply<ActivationResult>>,
        std::pair<std::integral_constant<std::uint32_t, 20>, CommandReply<JobState>>,
        std::pair<std::integral_constant<std::uint32_t, 21>, CommandReply<bool>>,
        std::pair<std::integral_constant<std::uint32_t, 22>, CommandReply<StateItem>>,
        std::pair<std::integral_constant<std::uint32_t, 23>, CommandReply<bool>>,
        std::pair<std::integral_constant<std::uint32_t, 24>, CommandReply<std::monostate>>,
        std::pair<std::integral_constant<std::uint32_t, 25>, CommandReply<DropResult>>>;

    // Query and control replies outside publication carry the read stamps.
    template <class Value> struct ReadReply {
        std::uint64_t read_sequence = 0;
        Identity identity_cursor = 0;
        Value value;
        BOOST_DESCRIBE_CLASS(ReadReply, (), (read_sequence, identity_cursor, value), (), ())
    };

    struct ContextCheats {
        bool enabled = false, ever_enabled = false, speed_up_gameplay = false;
    };
    BOOST_DESCRIBE_STRUCT(ContextCheats, (), (enabled, ever_enabled, speed_up_gameplay))
    struct ContextSession {
        double world_time = 0;
        Identity current_space = 0;
        Uid current_space_uid = 0;
        Nullable<Uid> current_playlist_uid;
        bool entry_seen = false;
        ContextCheats cheats;
    };
    BOOST_DESCRIBE_STRUCT(
        ContextSession,
        (),
        (world_time, current_space, current_space_uid, current_playlist_uid, entry_seen, cheats)
    )
    struct ContextDetail {
        Nullable<std::uint64_t> watch_id;
        Nullable<Identity> owner_item_id;
    };
    BOOST_DESCRIBE_STRUCT(ContextDetail, (), (watch_id, owner_item_id))
    struct Population {
        std::uint64_t items = 0, jobs = 0, initialized_spaces = 0;
    };
    BOOST_DESCRIBE_STRUCT(Population, (), (items, jobs, initialized_spaces))
    struct Context {
        std::uint64_t read_sequence = 0;
        Identity identity_cursor = 0;
        bool has_board_facts = false;
        ContextSession session;
        std::uint64_t board_epoch = 0;
        ContextDetail detail;
        Population population;
    };
    BOOST_DESCRIBE_STRUCT(
        Context,
        (),
        (read_sequence, identity_cursor, has_board_facts, session, board_epoch, detail, population)
    )

    struct Empty {};
    BOOST_DESCRIBE_STRUCT(Empty, (), ())
    struct ViewSelected {
        std::uint64_t view_revision = 0;
    };
    BOOST_DESCRIBE_STRUCT(ViewSelected, (), (view_revision))
    struct PublicationConsumed {
        bool pending = false;
    };
    BOOST_DESCRIBE_STRUCT(PublicationConsumed, (), (pending))

    using QueryReplies = std::tuple<
        std::pair<std::integral_constant<std::uint32_t, 64>, Checkpoint>,
        std::pair<std::integral_constant<std::uint32_t, 65>, Context>,
        std::pair<std::integral_constant<std::uint32_t, 66>, Publication>,
        std::pair<std::integral_constant<std::uint32_t, 67>, ReadReply<BoardRead>>,
        std::pair<std::integral_constant<std::uint32_t, 68>, ReadReply<Instances>>,
        std::pair<std::integral_constant<std::uint32_t, 69>, ReadReply<ProductionStatus>>,
        std::pair<std::integral_constant<std::uint32_t, 70>, ReadReply<BoardText>>,
        std::pair<std::integral_constant<std::uint32_t, 71>, ReadReply<Inspected>>,
        std::pair<std::integral_constant<std::uint32_t, 72>, ReadReply<Empty>>>;
    using ControlReplies = std::tuple<
        std::pair<std::integral_constant<std::uint32_t, 128>, ReadReply<ViewSelected>>,
        std::pair<std::integral_constant<std::uint32_t, 129>, ReadReply<Empty>>,
        std::pair<std::integral_constant<std::uint32_t, 130>, ReadReply<PublicationConsumed>>,
        std::pair<std::integral_constant<std::uint32_t, 131>, ReadReply<Empty>>>;

    struct Inspection {
        static constexpr std::array<std::pair<std::string_view, std::string_view>, 1> variant_fields{
            {{"engine", "engine"}}
        };
        bool world_integrity = false;
        std::optional<Failure> world_integrity_error;
    };
    BOOST_DESCRIBE_STRUCT(Inspection, (), (world_integrity, world_integrity_error))
} // namespace serakki::inline next::reply
