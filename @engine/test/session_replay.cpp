// long-file: 366 lines; Session wire tests share one construct, command and checkpoint harness over SKB3 bytes.
#include "skb3/service/reader.hpp"
#include "skb3/service/writer.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-command/schema/operation.hpp"
#include "skb3-query/schema/operation.hpp"
#include "check.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "session/session.hpp"
#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "location/schema/location.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string_view>
#include <vector>
#include <string>
#include <utility>

using namespace neon;
using serakki::identity::Identity;
using serakki::uid::Uid;

static std::string_view as_wire_string(const serakki::skb3::Writer &w) {
    return {reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size()};
}

static void write_body(serakki::skb3::Writer &w, std::span<const std::uint8_t> bytes) {
    constexpr std::size_t header_size = 5;
    for (const auto byte : bytes.subspan(header_size)) w.u8(byte);
}

static std::unique_ptr<Session> make_session(
    std::span<const std::uint8_t> config,
    std::span<const std::uint8_t> checkpoint = {}
) {
    serakki::skb3::Writer w;
    w.begin(serakki::skb3::message::Kind::construct);
    write_body(w, config);
    w.bool_val(false); // simpleMode
    if (checkpoint.empty()) {
        w.u8(0); // new
        for (std::uint32_t word = 1; word <= 4; ++word) w.varint(word);
    } else {
        w.u8(1); // restore (positional Checkpoint)
        for (const auto byte : checkpoint) w.u8(byte);
    }
    return Session::create(as_wire_string(w));
}

void test_construct_rejects_invalid_config(std::span<const std::uint8_t> config) {
    try {
        (void)make_session(config);
    } catch (const Failure &failure) {
        NEON_CHECK(failure.wire_code() == WireErrorCode::invalid_message);
        return;
    }
    NEON_CHECK(false);
}

static serakki::skb3::Writer command(Session &session, serakki::skb3::command::Operation op, const auto &write_payload) {
    serakki::skb3::Writer w;
    w.begin(serakki::skb3::message::Kind::command);
    w.varint(static_cast<std::uint64_t>(op));
    write_payload(w);
    session.execute_command(as_wire_string(w));
    serakki::skb3::Writer reply;
    session.write_command_reply(reply);
    return reply;
}

static serakki::skb3::Writer checkpoint(Session &session) {
    serakki::skb3::Writer q;
    q.begin(serakki::skb3::message::Kind::query);
    q.varint(static_cast<std::uint64_t>(serakki::skb3::query::Operation::checkpoint_save));
    serakki::skb3::Writer reply;
    session.handle_query(as_wire_string(q), reply);
    return reply;
}

/** Positions a reader at the Checkpoint body of a `checkpoint.save` query reply. */
static serakki::skb3::Reader read_checkpoint(const serakki::skb3::Writer &reply) {
    serakki::skb3::Reader r(reply.bytes());
    r.read_header(serakki::skb3::message::Kind::query);
    NEON_CHECK(r.varint() == static_cast<std::uint64_t>(serakki::skb3::query::Operation::checkpoint_save));
    return r;
}

static std::span<const std::uint8_t> checkpoint_body(const serakki::skb3::Writer &reply) {
    return reply.bytes().last(read_checkpoint(reply).remaining());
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
    (void)r.safe_int(false); // seq
    (void)r.safe_int(false); // cursor
    for (int i = 0; i < 4; ++i) (void)r.safe_int(false); // random
    const std::uint8_t flags = r.flags(0x07U);
    (void)r.safe_int(false); // timeOfDayMs
    (void)r.safe_int(false); // currentSpace
    if (flags & 1U) (void)r.safe_int(true);
    if (flags & 2U) (void)r.uid();
    const std::size_t sp_n = r.count(4);
    for (std::size_t i = 0; i < sp_n; ++i) {
        (void)r.safe_int(true);
        (void)r.safe_int(false);
        (void)r.uid();
        (void)r.uid();
    }
    DecodedCheckpoint out;
    const std::size_t it_n = r.count(7);
    for (std::size_t i = 0; i < it_n; ++i) {
        DecodedCheckpoint::Item it{};
        it.id = r.safe_int(true);
        (void)r.safe_int(true); // rev
        const std::uint8_t ifl = r.flags(7U);
        if (ifl & 1U) (void)r.safe_int(true);
        (void)r.uid();
        (void)r.read_loc();
        if (ifl & 2U) {
            const std::size_t cn = r.count(3);
            for (std::size_t j = 0; j < cn; ++j) {
                const Uid cuid = r.uid();
                const std::uint8_t cfl = r.flags(3U);
                const auto val = r.zigzag();
                if (cfl & 1U) (void)r.zigzag();
                if (cfl & 2U) (void)r.zigzag();
                it.counters.emplace_back(cuid, val);
            }
        }
        if (ifl & 4U) {
            const std::size_t sn = r.count(2);
            for (std::size_t j = 0; j < sn; ++j) {
                const Uid suid = r.uid();
                const std::uint64_t rem = r.safe_int(false);
                it.schedule.emplace_back(suid, rem);
            }
        }
        out.items.push_back(std::move(it));
    }
    const std::size_t jb_n = r.count(5);
    for (std::size_t i = 0; i < jb_n; ++i) {
        const Identity jid = r.safe_int(true);
        (void)r.safe_int(true);
        const Uid recipe = r.uid();
        (void)r.safe_int(false);
        const std::uint64_t rem = r.safe_int(false);
        out.jobs.push_back({jid, recipe, rem});
    }
    if (flags & 4U) {
        const std::size_t an = r.count(3);
        for (std::size_t i = 0; i < an; ++i) {
            (void)r.safe_int(true);
            (void)r.uid();
            if (r.read_bool()) {
                (void)r.uid();
                (void)r.safe_int(false);
                (void)r.safe_int(false);
            }
        }
    }
    r.require_complete();
    return out;
}

static void advance_both(Session &left, Session &right, std::uint64_t steps) {
    const auto payload = [steps](serakki::skb3::Writer &w) { w.varint(steps); };
    const auto a = command(left, serakki::skb3::command::Operation::simulation_advance, payload);
    const auto b = command(right, serakki::skb3::command::Operation::simulation_advance, payload);
    NEON_CHECK(std::ranges::equal(a.bytes(), b.bytes()));
    NEON_CHECK(std::ranges::equal(checkpoint(left).bytes(), checkpoint(right).bytes()));
}

void test_session_checkpoint_replay(std::span<const std::uint8_t> config) {
    auto uninterrupted = make_session(config);
    auto sibling = make_session(config);
    const auto empty_payload = [](serakki::skb3::Writer &) {};
    const auto started = command(*uninterrupted, serakki::skb3::command::Operation::game_start, empty_payload);
    const auto other_start = command(*sibling, serakki::skb3::command::Operation::game_start, empty_payload);
    NEON_CHECK(std::ranges::equal(started.bytes(), other_start.bytes()));

    const auto initial_bytes = checkpoint(*uninterrupted);
    const auto initial = decode_checkpoint(initial_bytes);
    NEON_CHECK(initial.items.size() == 2);
    const Identity owner = initial.items[0].id;
    const auto start_job = [owner](serakki::skb3::Writer &w) {
        w.u8(0); // origin: tool
        w.varint(owner);
        w.varint(301U);
    };
    const auto paid = command(*uninterrupted, serakki::skb3::command::Operation::production_start, start_job);
    const auto other_paid = command(*sibling, serakki::skb3::command::Operation::production_start, start_job);
    NEON_CHECK(std::ranges::equal(paid.bytes(), other_paid.bytes()));
    advance_both(*uninterrupted, *sibling, 7);

    const auto saved = checkpoint(*uninterrupted);
    const auto saved_checkpoint = decode_checkpoint(saved);
    NEON_CHECK(saved_checkpoint.jobs.size() == 1 && saved_checkpoint.jobs[0].recipe == 301U);
    const std::uint64_t remaining_ms = saved_checkpoint.jobs[0].remaining_ms;
    NEON_CHECK(remaining_ms > 2 * kStepMs && remaining_ms % kStepMs == 0);
    NEON_CHECK(saved_checkpoint.items[0].schedule.size() == 1 && saved_checkpoint.items[0].schedule[0].first == 201 &&
               saved_checkpoint.items[0].schedule[0].second == 200);

    auto restored = make_session(config, checkpoint_body(saved));
    NEON_CHECK(std::ranges::equal(saved.bytes(), checkpoint(*restored).bytes()));
    advance_both(*uninterrupted, *restored, 1);
    advance_both(*uninterrupted, *restored, remaining_ms / kStepMs - 2);
    const auto before_due = decode_checkpoint(checkpoint(*restored));
    NEON_CHECK(before_due.jobs.size() == 1 && before_due.jobs[0].remaining_ms == kStepMs);

    advance_both(*uninterrupted, *restored, 1);
    const auto settled = decode_checkpoint(checkpoint(*restored));
    NEON_CHECK(settled.jobs.empty());
    NEON_CHECK(settled.items[0].counters.size() == 1 && settled.items[0].counters[0].second == 17);
    advance_both(*uninterrupted, *restored, 3);
    const auto continued = decode_checkpoint(checkpoint(*restored));
    NEON_CHECK(continued.items[0].counters.size() == 1 && continued.items[0].counters[0].second == 18);

    serakki::skb3::Writer inspection;
    restored->inspect(inspection);
    serakki::skb3::Reader ir(inspection.bytes());
    ir.read_header(serakki::skb3::message::Kind::inspection);
    NEON_CHECK(ir.text() == "engine");
    NEON_CHECK(ir.read_bool() == true);
    NEON_CHECK(ir.read_bool() == false);
    ir.require_complete();
}

/** Positions a reader after the transaction header of a command reply, at its events. */
static serakki::skb3::Reader read_command_reply(const serakki::skb3::Writer &reply, serakki::skb3::command::Operation op) {
    serakki::skb3::Reader r(reply.bytes());
    r.read_header(serakki::skb3::message::Kind::command);
    NEON_CHECK(r.varint() == static_cast<std::uint64_t>(op));
    (void)r.safe_int(false); // sequence
    (void)r.safe_int(false); // identityCursor
    return r;
}

static WireErrorCode command_failure(const serakki::skb3::Writer &reply, serakki::skb3::command::Operation op) {
    serakki::skb3::Reader r = read_command_reply(reply, op);
    NEON_CHECK(r.count(1) == 0);
    NEON_CHECK(r.u8() == 1U);
    (void)r.u8(); // failure kind
    return static_cast<WireErrorCode>(r.varint());
}

static void write_location(serakki::skb3::Writer &w, Identity space, std::uint64_t x, std::uint64_t y) {
    w.varint(space);
    w.varint(x);
    w.varint(y);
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
    saved.varint(0); // sequence
    saved.varint(other_item + 2); // identityCursor after both revisions
    for (std::uint32_t word = 1; word <= 4; ++word) saved.varint(word);
    saved.u8(0); /* State flags. */
    saved.varint(43'200'000);
    saved.varint(home);
    saved.varint(2);
    for (const auto [space, uid] : {std::pair{home, 10U}, std::pair{other, 11U}}) {
        saved.varint(space);
        saved.varint(0);
        saved.varint(uid);
        saved.varint(uid);
    }
    saved.varint(2);
    for (const auto [item, space] : {std::pair{home_item, home}, std::pair{other_item, other}}) {
        saved.varint(item);
        saved.varint(item + 2); // revision
        saved.u8(0);
        saved.varint(2); // itemUid
        write_location(saved, space, 0, 0);
    }
    saved.varint(0); // jobs
    auto session = make_session(config, saved.bytes());

    const auto spawned = command(*session, serakki::skb3::command::Operation::item_spawn, [](serakki::skb3::Writer &w) {
        w.varint(2);
        w.bool_val(false);
    });
    serakki::skb3::Reader sr = read_command_reply(spawned, serakki::skb3::command::Operation::item_spawn);
    NEON_CHECK(sr.count(1) == 1);
    NEON_CHECK(sr.u8() == 11U); // item:spawned
    const Identity spawned_id = sr.safe_int(true);
    NEON_CHECK(spawned_id > other_item + 2);
    NEON_CHECK(sr.uid() == 2U);
    NEON_CHECK(sr.safe_int(false) == 0U); // originItemId
    const auto spawned_at = sr.read_loc();
    NEON_CHECK(sr.u8() == 0U);
    NEON_CHECK(sr.safe_int(true) == spawned_id);
    const Identity spawned_revision = sr.safe_int(true);
    NEON_CHECK(sr.flags(7U) == 0U);
    NEON_CHECK(sr.uid() == 2U);
    NEON_CHECK(sr.read_loc() == spawned_at);
    sr.require_complete();
    NEON_CHECK(spawned_at.space == home && spawned_at != (serakki::board::location::Location{{0, 0}, home}));

    const auto remove_exact = [](Identity item, Identity revision) {
        return [=](serakki::skb3::Writer &w) {
            w.u8(0); // origin: tool
            w.u8(1); // exact
            w.varint(item);
            w.varint(revision);
        };
    };
    const auto remove_semantic = [](std::uint8_t origin, Identity item, Identity space) {
        return [=](serakki::skb3::Writer &w) {
            w.u8(origin);
            if (origin == 2U) w.varint(0); // boardEpoch
            w.u8(0); // semantic
            w.varint(item);
            w.varint(2);
            write_location(w, space, 0, 0);
        };
    };
    constexpr auto remove = serakki::skb3::command::Operation::item_remove;
    NEON_CHECK(
        command_failure(command(*session, remove, remove_exact(other_item, other_item + 2)), remove) ==
        WireErrorCode::item_outside_active_space
    );
    NEON_CHECK(
        command_failure(command(*session, remove, remove_semantic(2, other_item, other)), remove) ==
        WireErrorCode::item_outside_active_space
    );
    NEON_CHECK(
        command_failure(command(*session, remove, remove_semantic(1, home_item, home)), remove) ==
        WireErrorCode::invalid_message
    );
    NEON_CHECK(decode_checkpoint(checkpoint(*session)).items.size() == 3);

    (void)command(*session, remove, remove_semantic(2, home_item, home));
    (void)command(*session, remove, remove_exact(spawned_id, spawned_revision));
    const auto remaining = decode_checkpoint(checkpoint(*session));
    NEON_CHECK(remaining.items.size() == 1 && remaining.items[0].id == other_item);
}
