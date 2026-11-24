// long-file: 380 lines; Session wire tests share one construct, command and checkpoint harness over SKB3 bytes.
#include "skb3-message/schema/kind.hpp"
#include "skb3-command/schema/operation.hpp"
#include "skb3-query/schema/operation.hpp"
#include "check.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "simulation/constant/step_ms.hpp"
#include "session/fn/command.hpp"
#include "session/fn/create.hpp"
#include "session/fn/inspect.hpp"
#include "session/fn/query.hpp"
#include "session/schema/session.hpp"
#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "location/schema/location.hpp"
#include "board-location/fn/read.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"
#include "skb3/schema/writer.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string_view>
#include <vector>
#include <string>
#include <utility>

namespace wire = serakki::skb3;

using serakki::simulation::kStepMs;
using serakki::error::Failure;
using serakki::error::WireErrorCode;
using serakki::identity::Identity;
using serakki::session::Session;
using serakki::uid::Uid;

static std::string_view as_wire_string(const serakki::skb3::Writer &w) {
    return {reinterpret_cast<const char *>(wire::writer::bytes(w).data()), wire::writer::bytes(w).size()};
}

static void write_body(serakki::skb3::Writer &w, std::span<const std::uint8_t> bytes) {
    constexpr std::size_t header_size = 5;
    for (const auto byte : bytes.subspan(header_size)) wire::writer::u8(w, byte);
}

static std::unique_ptr<Session> make_session(
    std::span<const std::uint8_t> config,
    std::span<const std::uint8_t> checkpoint = {}
) {
    serakki::skb3::Writer w;
    wire::writer::begin(w, serakki::skb3::message::Kind::construct);
    write_body(w, config);
    wire::writer::boolean(w, false); // simpleMode
    if (checkpoint.empty()) {
        wire::writer::u8(w, 0); // new
        for (std::uint32_t word = 1; word <= 4; ++word) wire::writer::varint(w, word);
    } else {
        wire::writer::u8(w, 1); // restore (positional Checkpoint)
        for (const auto byte : checkpoint) wire::writer::u8(w, byte);
    }
    return serakki::session::create(as_wire_string(w));
}

void test_construct_rejects_invalid_config(std::span<const std::uint8_t> config) {
    try {
        (void)make_session(config);
    } catch (const Failure &failure) {
        ENGINE_CHECK(failure.code == WireErrorCode::invalid_message);
        return;
    }
    ENGINE_CHECK(false);
}

static serakki::skb3::Writer command(Session &session, serakki::skb3::command::Operation op, const auto &write_payload) {
    serakki::skb3::Writer w;
    wire::writer::begin(w, serakki::skb3::message::Kind::command);
    wire::writer::varint(w, static_cast<std::uint64_t>(op));
    write_payload(w);
    serakki::skb3::Writer reply;
    serakki::session::command(session, as_wire_string(w), reply);
    return reply;
}

static serakki::skb3::Writer checkpoint(Session &session) {
    serakki::skb3::Writer q;
    wire::writer::begin(q, serakki::skb3::message::Kind::query);
    wire::writer::varint(q, static_cast<std::uint64_t>(serakki::skb3::query::Operation::checkpoint_save));
    serakki::skb3::Writer reply;
    serakki::session::query(session, as_wire_string(q), reply);
    return reply;
}

/** Positions a reader at the Checkpoint body of a `checkpoint.save` query reply. */
static serakki::skb3::Reader read_checkpoint(const serakki::skb3::Writer &reply) {
    auto r = wire::reader::open(wire::writer::bytes(reply));
    wire::reader::header(r, serakki::skb3::message::Kind::query);
    ENGINE_CHECK(wire::reader::varint(r) == static_cast<std::uint64_t>(serakki::skb3::query::Operation::checkpoint_save));
    return r;
}

static std::span<const std::uint8_t> checkpoint_body(const serakki::skb3::Writer &reply) {
    return wire::writer::bytes(reply).last(wire::reader::remaining(read_checkpoint(reply)));
}

struct DecodedCheckpoint {
    struct Item {
        Identity id = 0;
        std::vector<std::pair<Uid, std::int64_t>> counters;
        std::vector<std::pair<Uid, std::uint64_t>> schedule;
    };
    struct Job {
        Identity id = 0;
        Uid recipe = 0;
        std::uint64_t remaining_ms = 0;
    };
    std::vector<Item> items;
    std::vector<Job> jobs;
};

static DecodedCheckpoint decode_checkpoint(const serakki::skb3::Writer &reply) {
    serakki::skb3::Reader r = read_checkpoint(reply);
    (void)wire::reader::safe_int(r, false); // seq
    (void)wire::reader::safe_int(r, false); // cursor
    for (int i = 0; i < 4; ++i) (void)wire::reader::safe_int(r, false); // random
    const std::uint8_t flags = wire::reader::flags(r, 0x07U);
    (void)wire::reader::safe_int(r, false); // timeOfDayMs
    (void)wire::reader::safe_int(r, false); // currentSpace
    if (flags & 1U) (void)wire::reader::safe_int(r, true);
    if (flags & 2U) (void)wire::reader::uid(r);
    const std::size_t sp_n = wire::reader::count(r, 4);
    for (std::size_t i = 0; i < sp_n; ++i) {
        (void)wire::reader::safe_int(r, true);
        (void)wire::reader::safe_int(r, false);
        (void)wire::reader::uid(r);
        (void)wire::reader::uid(r);
    }
    DecodedCheckpoint out;
    const std::size_t it_n = wire::reader::count(r, 7);
    for (std::size_t i = 0; i < it_n; ++i) {
        DecodedCheckpoint::Item it{};
        it.id = wire::reader::safe_int(r, true);
        (void)wire::reader::safe_int(r, true); // rev
        const std::uint8_t ifl = wire::reader::flags(r, 7U);
        if (ifl & 1U) (void)wire::reader::safe_int(r, true);
        (void)wire::reader::uid(r);
        (void)serakki::board::location::skb3::read(r);
        if (ifl & 2U) {
            const std::size_t cn = wire::reader::count(r, 3);
            for (std::size_t j = 0; j < cn; ++j) {
                const Uid cuid = wire::reader::uid(r);
                const std::uint8_t cfl = wire::reader::flags(r, 3U);
                const auto val = wire::reader::zigzag(r);
                if (cfl & 1U) (void)wire::reader::zigzag(r);
                if (cfl & 2U) (void)wire::reader::zigzag(r);
                it.counters.emplace_back(cuid, val);
            }
        }
        if (ifl & 4U) {
            const std::size_t sn = wire::reader::count(r, 2);
            for (std::size_t j = 0; j < sn; ++j) {
                const Uid suid = wire::reader::uid(r);
                const std::uint64_t rem = wire::reader::safe_int(r, false);
                it.schedule.emplace_back(suid, rem);
            }
        }
        out.items.push_back(std::move(it));
    }
    const std::size_t jb_n = wire::reader::count(r, 5);
    for (std::size_t i = 0; i < jb_n; ++i) {
        const Identity jid = wire::reader::safe_int(r, true);
        (void)wire::reader::safe_int(r, true);
        const Uid recipe = wire::reader::uid(r);
        (void)wire::reader::safe_int(r, false);
        const std::uint64_t rem = wire::reader::safe_int(r, false);
        out.jobs.push_back({jid, recipe, rem});
    }
    if (flags & 4U) {
        const std::size_t an = wire::reader::count(r, 3);
        for (std::size_t i = 0; i < an; ++i) {
            (void)wire::reader::safe_int(r, true);
            (void)wire::reader::uid(r);
            if (wire::reader::boolean(r)) {
                (void)wire::reader::uid(r);
                (void)wire::reader::safe_int(r, false);
                (void)wire::reader::safe_int(r, false);
            }
        }
    }
    wire::reader::require_complete(r);
    return out;
}

static void advance_both(Session &left, Session &right, std::uint64_t steps) {
    const auto payload = [steps](serakki::skb3::Writer &w) { wire::writer::varint(w, steps); };
    const auto a = command(left, serakki::skb3::command::Operation::simulation_advance, payload);
    const auto b = command(right, serakki::skb3::command::Operation::simulation_advance, payload);
    ENGINE_CHECK(std::ranges::equal(wire::writer::bytes(a), wire::writer::bytes(b)));
    ENGINE_CHECK(std::ranges::equal(wire::writer::bytes(checkpoint(left)), wire::writer::bytes(checkpoint(right))));
}

void test_session_checkpoint_replay(std::span<const std::uint8_t> config) {
    auto uninterrupted = make_session(config);
    auto sibling = make_session(config);
    const auto empty_payload = [](serakki::skb3::Writer &) {};
    const auto started = command(*uninterrupted, serakki::skb3::command::Operation::game_start, empty_payload);
    const auto other_start = command(*sibling, serakki::skb3::command::Operation::game_start, empty_payload);
    ENGINE_CHECK(std::ranges::equal(wire::writer::bytes(started), wire::writer::bytes(other_start)));

    const auto initial_bytes = checkpoint(*uninterrupted);
    const auto initial = decode_checkpoint(initial_bytes);
    ENGINE_CHECK(initial.items.size() == 2);
    const Identity owner = initial.items[0].id;
    const auto start_job = [owner](serakki::skb3::Writer &w) {
        wire::writer::u8(w, 0); // origin: tool
        wire::writer::varint(w, owner);
        wire::writer::varint(w, 301U);
    };
    const auto paid = command(*uninterrupted, serakki::skb3::command::Operation::production_start, start_job);
    const auto other_paid = command(*sibling, serakki::skb3::command::Operation::production_start, start_job);
    ENGINE_CHECK(std::ranges::equal(wire::writer::bytes(paid), wire::writer::bytes(other_paid)));
    advance_both(*uninterrupted, *sibling, 7);

    const auto saved = checkpoint(*uninterrupted);
    const auto saved_checkpoint = decode_checkpoint(saved);
    ENGINE_CHECK(saved_checkpoint.jobs.size() == 1 && saved_checkpoint.jobs[0].recipe == 301U);
    const std::uint64_t remaining_ms = saved_checkpoint.jobs[0].remaining_ms;
    ENGINE_CHECK(remaining_ms > 2 * kStepMs && remaining_ms % kStepMs == 0);
    ENGINE_CHECK(saved_checkpoint.items[0].schedule.size() == 1 && saved_checkpoint.items[0].schedule[0].first == 201 &&
               saved_checkpoint.items[0].schedule[0].second == 200);

    auto restored = make_session(config, checkpoint_body(saved));
    ENGINE_CHECK(std::ranges::equal(wire::writer::bytes(saved), wire::writer::bytes(checkpoint(*restored))));
    advance_both(*uninterrupted, *restored, 1);
    advance_both(*uninterrupted, *restored, remaining_ms / kStepMs - 2);
    const auto before_due = decode_checkpoint(checkpoint(*restored));
    ENGINE_CHECK(before_due.jobs.size() == 1 && before_due.jobs[0].remaining_ms == kStepMs);

    advance_both(*uninterrupted, *restored, 1);
    const auto settled = decode_checkpoint(checkpoint(*restored));
    ENGINE_CHECK(settled.jobs.empty());
    ENGINE_CHECK(settled.items[0].counters.size() == 1 && settled.items[0].counters[0].second == 17);
    advance_both(*uninterrupted, *restored, 3);
    const auto continued = decode_checkpoint(checkpoint(*restored));
    ENGINE_CHECK(continued.items[0].counters.size() == 1 && continued.items[0].counters[0].second == 18);

    serakki::skb3::Writer inspection;
    serakki::session::inspect(*restored, inspection);
    auto ir = wire::reader::open(wire::writer::bytes(inspection));
    wire::reader::header(ir, serakki::skb3::message::Kind::inspection);
    ENGINE_CHECK(wire::reader::text(ir) == "engine");
    ENGINE_CHECK(wire::reader::boolean(ir) == true);
    ENGINE_CHECK(wire::reader::boolean(ir) == false);
    wire::reader::require_complete(ir);
}

/** Positions a reader after the transaction header of a command reply, at its events. */
static serakki::skb3::Reader read_command_reply(const serakki::skb3::Writer &reply, serakki::skb3::command::Operation op) {
    auto r = wire::reader::open(wire::writer::bytes(reply));
    wire::reader::header(r, serakki::skb3::message::Kind::command);
    ENGINE_CHECK(wire::reader::varint(r) == static_cast<std::uint64_t>(op));
    (void)wire::reader::safe_int(r, false); // sequence
    (void)wire::reader::safe_int(r, false); // identityCursor
    return r;
}

static WireErrorCode command_failure(const serakki::skb3::Writer &reply, serakki::skb3::command::Operation op) {
    serakki::skb3::Reader r = read_command_reply(reply, op);
    ENGINE_CHECK(wire::reader::count(r, 1) == 0);
    ENGINE_CHECK(wire::reader::u8(r) == 1U);
    (void)wire::reader::u8(r); // failure kind
    return static_cast<WireErrorCode>(wire::reader::varint(r));
}

static void write_location(serakki::skb3::Writer &w, Identity space, std::uint64_t x, std::uint64_t y) {
    wire::writer::varint(w, space);
    wire::writer::varint(w, x);
    wire::writer::varint(w, y);
}

/**
 * Item spawning publishes its creation like any other spawn, and Item removal
 * accepts only Items of the active Space for every origin.
 */
void test_session_item_spawn_and_remove(std::span<const std::uint8_t> config) {
    constexpr Identity home = 1;
    constexpr Identity other = 2;
    constexpr Identity home_item = 3;
    constexpr Identity other_item = 4;
    serakki::skb3::Writer saved;
    wire::writer::varint(saved, 0); // sequence
    wire::writer::varint(saved, other_item + 2); // identityCursor after both revisions
    for (std::uint32_t word = 1; word <= 4; ++word) wire::writer::varint(saved, word);
    wire::writer::u8(saved, 0); /* State flags. */
    wire::writer::varint(saved, 43'200'000);
    wire::writer::varint(saved, home);
    wire::writer::varint(saved, 2);
    for (const auto [space, uid] : {std::pair{home, 10U}, std::pair{other, 11U}}) {
        wire::writer::varint(saved, space);
        wire::writer::varint(saved, 0);
        wire::writer::varint(saved, uid);
        wire::writer::varint(saved, uid);
    }
    wire::writer::varint(saved, 2);
    for (const auto [item, space] : {std::pair{home_item, home}, std::pair{other_item, other}}) {
        wire::writer::varint(saved, item);
        wire::writer::varint(saved, item + 2); // revision
        wire::writer::u8(saved, 0);
        wire::writer::varint(saved, 2); // itemUid
        write_location(saved, space, 0, 0);
    }
    wire::writer::varint(saved, 0); // jobs
    auto session = make_session(config, wire::writer::bytes(saved));

    const auto spawned = command(*session, serakki::skb3::command::Operation::item_spawn, [](serakki::skb3::Writer &w) {
        wire::writer::varint(w, 2);
        wire::writer::boolean(w, false);
    });
    serakki::skb3::Reader sr = read_command_reply(spawned, serakki::skb3::command::Operation::item_spawn);
    ENGINE_CHECK(wire::reader::count(sr, 1) == 1);
    ENGINE_CHECK(wire::reader::u8(sr) == 11U); // item:spawned
    const Identity spawned_id = wire::reader::safe_int(sr, true);
    ENGINE_CHECK(spawned_id > other_item + 2);
    ENGINE_CHECK(wire::reader::uid(sr) == 2U);
    ENGINE_CHECK(wire::reader::safe_int(sr, false) == 0U); // originItemId
    const auto spawned_at = serakki::board::location::skb3::read(sr);
    ENGINE_CHECK(wire::reader::u8(sr) == 0U);
    ENGINE_CHECK(wire::reader::safe_int(sr, true) == spawned_id);
    const Identity spawned_revision = wire::reader::safe_int(sr, true);
    ENGINE_CHECK(wire::reader::flags(sr, 7U) == 0U);
    ENGINE_CHECK(wire::reader::uid(sr) == 2U);
    ENGINE_CHECK(serakki::board::location::skb3::read(sr) == spawned_at);
    wire::reader::require_complete(sr);
    ENGINE_CHECK(spawned_at.space == home && spawned_at != (serakki::board::location::Location{{0, 0}, home}));

    const auto remove_exact = [](Identity item, Identity revision) {
        return [=](serakki::skb3::Writer &w) {
            wire::writer::u8(w, 0); // origin: tool
            wire::writer::u8(w, 1); // exact
            wire::writer::varint(w, item);
            wire::writer::varint(w, revision);
        };
    };
    const auto remove_semantic = [](std::uint8_t origin, Identity item, Identity space) {
        return [=](serakki::skb3::Writer &w) {
            wire::writer::u8(w, origin);
            if (origin == 2U) wire::writer::varint(w, 0); // boardEpoch
            wire::writer::u8(w, 0); // semantic
            wire::writer::varint(w, item);
            wire::writer::varint(w, 2);
            write_location(w, space, 0, 0);
        };
    };
    constexpr auto remove = serakki::skb3::command::Operation::item_remove;
    ENGINE_CHECK(
        command_failure(command(*session, remove, remove_exact(other_item, other_item + 2)), remove) ==
        WireErrorCode::item_outside_active_space
    );
    ENGINE_CHECK(
        command_failure(command(*session, remove, remove_semantic(2, other_item, other)), remove) ==
        WireErrorCode::item_outside_active_space
    );
    ENGINE_CHECK(
        command_failure(command(*session, remove, remove_semantic(1, home_item, home)), remove) ==
        WireErrorCode::invalid_message
    );
    ENGINE_CHECK(decode_checkpoint(checkpoint(*session)).items.size() == 3);

    (void)command(*session, remove, remove_semantic(2, home_item, home));
    (void)command(*session, remove, remove_exact(spawned_id, spawned_revision));
    const auto remaining = decode_checkpoint(checkpoint(*session));
    ENGINE_CHECK(remaining.items.size() == 1 && remaining.items[0].id == other_item);
}
