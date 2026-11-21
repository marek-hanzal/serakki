#include "check.hpp"
#include "kernel/types.hpp"
#include "protocol/skb2.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
#include "session/session.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <string_view>

using namespace neon;

static std::string_view as_wire_string(const Skb2Writer &w) {
    return {reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size()};
}

static void write_value_body(Skb2Writer &w, std::span<const std::uint8_t> bytes) {
    // A config or checkpoint is embedded as a value within the constructor's own envelope.
    constexpr std::size_t envelope_size = sizeof(skb2::kMagic) + sizeof(skb2::MessageKind);
    for (const auto byte : bytes.subspan(envelope_size)) w.u8(byte);
}

static std::unique_ptr<Session> make_session(
    std::span<const std::uint8_t> config,
    std::span<const std::uint8_t> checkpoint = {}
) {
    Skb2Writer w;
    w.begin_value();
    w.object(3);
    w.key("config");
    write_value_body(w, config);
    w.key("preferences");
    w.object(2);
    w.field("simpleMode", false);
    w.field("cheats", false);
    w.key("initial");
    w.object(2);
    if (checkpoint.empty()) {
        w.field("kind", "new");
        w.key("random");
        w.array(4);
        for (std::uint32_t word = 1; word <= 4; ++word) w.int_val(word);
    } else {
        w.field("kind", "restore");
        w.key("checkpoint");
        write_value_body(w, checkpoint);
    }
    const Skb2Doc doc(as_wire_string(w));
    return Session::create(doc.root());
}

static Skb2Writer command(Session &session, skb2::CommandOp op, const auto &write_payload) {
    Skb2Writer w;
    w.begin_value();
    w.object(2);
    w.field("op", static_cast<std::uint64_t>(op));
    w.key("payload");
    write_payload(w);
    const Skb2Doc doc(as_wire_string(w));
    session.execute_command(doc.root());
    Skb2Writer reply;
    session.write_command_reply(reply, {});
    return reply;
}

static Skb2Writer checkpoint(const Session &session) {
    Skb2Writer w;
    session.write_snapshot(w, false);
    return w;
}

static void advance_both(Session &left, Session &right, std::uint64_t steps) {
    const auto payload = [steps](Skb2Writer &w) {
        w.object(1);
        w.field("steps", steps);
    };
    const auto a = command(left, skb2::CommandOp::simulation_advance, payload);
    const auto b = command(right, skb2::CommandOp::simulation_advance, payload);
    NEON_CHECK(std::ranges::equal(a.bytes(), b.bytes()));
    NEON_CHECK(std::ranges::equal(checkpoint(left).bytes(), checkpoint(right).bytes()));
}

void test_session_checkpoint_replay(std::span<const std::uint8_t> config) {
    auto uninterrupted = make_session(config);
    auto sibling = make_session(config);
    const auto empty_payload = [](Skb2Writer &w) { w.object(0); };
    const auto started = command(*uninterrupted, skb2::CommandOp::game_start, empty_payload);
    const auto other_start = command(*sibling, skb2::CommandOp::game_start, empty_payload);
    NEON_CHECK(std::ranges::equal(started.bytes(), other_start.bytes()));

    const auto initial_bytes = checkpoint(*uninterrupted);
    const Skb2Doc initial(as_wire_string(initial_bytes));
    const auto items = initial.root().at("state").at("items");
    NEON_CHECK(items.size() == 2);
    const auto owner = static_cast<Identity>(items.elem(0).at("id").as_number());
    const auto start_job = [owner](Skb2Writer &w) {
        w.object(3);
        w.key("origin");
        w.object(1);
        w.field("kind", "tool");
        w.field("ownerItemId", owner);
        w.field("productionUid", 301U);
    };
    const auto paid = command(*uninterrupted, skb2::CommandOp::production_start, start_job);
    const auto other_paid = command(*sibling, skb2::CommandOp::production_start, start_job);
    NEON_CHECK(std::ranges::equal(paid.bytes(), other_paid.bytes()));
    advance_both(*uninterrupted, *sibling, 7);

    const auto saved = checkpoint(*uninterrupted);
    const Skb2Doc saved_doc(as_wire_string(saved));
    const auto saved_state = saved_doc.root().at("state");
    const auto jobs = saved_state.at("jobs");
    NEON_CHECK(jobs.size() == 1);
    const auto remaining_ms = static_cast<std::uint64_t>(jobs.elem(0).at("remainingMs").as_number());
    NEON_CHECK(remaining_ms > 2 * kStepMs && remaining_ms % kStepMs == 0);
    NEON_CHECK(saved_state.at("items").elem(0).at("schedule").at("201").at("remainingMs").as_number() == 200);

    auto restored = make_session(config, saved.bytes());
    NEON_CHECK(std::ranges::equal(saved.bytes(), checkpoint(*restored).bytes()));
    advance_both(*uninterrupted, *restored, 1);
    advance_both(*uninterrupted, *restored, remaining_ms / kStepMs - 2);
    const auto before_due = checkpoint(*restored);
    const Skb2Doc before_due_doc(as_wire_string(before_due));
    const auto pending = before_due_doc.root().at("state").at("jobs");
    NEON_CHECK(pending.size() == 1 && pending.elem(0).at("remainingMs").as_number() == kStepMs);

    advance_both(*uninterrupted, *restored, 1);
    const auto settled = checkpoint(*restored);
    const Skb2Doc settled_doc(as_wire_string(settled));
    const auto settled_state = settled_doc.root().at("state");
    NEON_CHECK(settled_state.at("jobs").size() == 0);
    NEON_CHECK(settled_state.at("items").elem(0).at("counters").at("101").at("value").as_number() == 17);
    advance_both(*uninterrupted, *restored, 3);
    const auto continued = checkpoint(*restored);
    const Skb2Doc continued_doc(as_wire_string(continued));
    const auto continued_owner = continued_doc.root().at("state").at("items").elem(0);
    NEON_CHECK(continued_owner.at("counters").at("101").at("value").as_number() == 18);

    Skb2Writer inspection;
    restored->write_world_inspection(inspection);
    const Skb2Doc inspected(as_wire_string(inspection));
    NEON_CHECK(inspected.root().at("worldIntegrity").as_bool());
}
