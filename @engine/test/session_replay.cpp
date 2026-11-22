#include "check.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3.hpp"
#include "protocol/skb3_reader.hpp"
#include "protocol/skb3_writer.hpp"
#include "session/session.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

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

static std::string_view as_wire_string(const Skb3Writer &w) {
    return {reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size()};
}

static void write_body(Skb3Writer &w, std::span<const std::uint8_t> bytes) {
    constexpr std::size_t header_size = 5;
    for (const auto byte : bytes.subspan(header_size)) w.u8(byte);
}

static std::unique_ptr<Session> make_session(
    std::span<const std::uint8_t> config,
    std::span<const std::uint8_t> checkpoint = {}
) {
    Skb3Writer w;
    w.begin(skb3::MessageKind::construct);
    write_body(w, config);
    w.bool_val(false); // simpleMode
    w.bool_val(false); // cheats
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

static Skb3Writer command(Session &session, skb3::CommandOp op, const auto &write_payload) {
    Skb3Writer w;
    w.begin(skb3::MessageKind::command);
    w.varint(static_cast<std::uint64_t>(op));
    write_payload(w);
    session.execute_command(as_wire_string(w));
    Skb3Writer reply;
    session.write_command_reply(reply);
    return reply;
}

static Skb3Writer checkpoint(Session &session) {
    Skb3Writer q;
    q.begin(skb3::MessageKind::query);
    q.varint(static_cast<std::uint64_t>(skb3::QueryOp::checkpoint_save));
    Skb3Writer reply;
    session.handle_query(as_wire_string(q), reply);
    return reply;
}

/** Positions a reader at the Checkpoint body of a `checkpoint.save` query reply. */
static Skb3Reader read_checkpoint(const Skb3Writer &reply) {
    Skb3Reader r(reply.bytes());
    r.read_header(skb3::MessageKind::query);
    NEON_CHECK(r.varint() == static_cast<std::uint64_t>(skb3::QueryOp::checkpoint_save));
    return r;
}

static std::span<const std::uint8_t> checkpoint_body(const Skb3Writer &reply) {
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

static DecodedCheckpoint decode_checkpoint(const Skb3Writer &reply) {
    Skb3Reader r = read_checkpoint(reply);
    (void)r.safe_int(false); // seq
    (void)r.safe_int(false); // cursor
    for (int i = 0; i < 4; ++i) (void)r.safe_int(false); // random
    const std::uint8_t flags = r.flags(0x3FU);
    (void)r.safe_int(false); // timeOfDayMs
    (void)r.safe_int(false); // currentSpace
    if (flags & 8U) (void)r.safe_int(true);
    if (flags & 16U) (void)r.uid();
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
    if (flags & 32U) {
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
    const auto payload = [steps](Skb3Writer &w) { w.varint(steps); };
    const auto a = command(left, skb3::CommandOp::simulation_advance, payload);
    const auto b = command(right, skb3::CommandOp::simulation_advance, payload);
    NEON_CHECK(std::ranges::equal(a.bytes(), b.bytes()));
    NEON_CHECK(std::ranges::equal(checkpoint(left).bytes(), checkpoint(right).bytes()));
}

void test_session_checkpoint_replay(std::span<const std::uint8_t> config) {
    auto uninterrupted = make_session(config);
    auto sibling = make_session(config);
    const auto empty_payload = [](Skb3Writer &) {};
    const auto started = command(*uninterrupted, skb3::CommandOp::game_start, empty_payload);
    const auto other_start = command(*sibling, skb3::CommandOp::game_start, empty_payload);
    NEON_CHECK(std::ranges::equal(started.bytes(), other_start.bytes()));

    const auto initial_bytes = checkpoint(*uninterrupted);
    const auto initial = decode_checkpoint(initial_bytes);
    NEON_CHECK(initial.items.size() == 2);
    const Identity owner = initial.items[0].id;
    const auto start_job = [owner](Skb3Writer &w) {
        w.u8(0); // origin: tool
        w.varint(owner);
        w.varint(301U);
    };
    const auto paid = command(*uninterrupted, skb3::CommandOp::production_start, start_job);
    const auto other_paid = command(*sibling, skb3::CommandOp::production_start, start_job);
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

    Skb3Writer inspection;
    restored->write_world_inspection(inspection);
    Skb3Reader ir(inspection.bytes());
    ir.read_header(skb3::MessageKind::inspection);
    NEON_CHECK(ir.text() == "engine");
    NEON_CHECK(ir.read_bool() == true);
    NEON_CHECK(ir.read_bool() == false);
    ir.require_complete();
}
