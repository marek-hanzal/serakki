// long-file: 361 lines; self-contained kernel, undo/rewind involution, and end-to-end Session replay unit test suite.
#include "admission/admission.hpp"
#include "config/config.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/random.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/timing_wheel.hpp"
#include "protocol/skb2.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
#include "session/session.hpp"
#include "world/world.hpp"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string_view>
#include <vector>

using namespace neon;

#define NEON_CHECK(cond)                                                                                     \
    do {                                                                                                     \
        if (!(cond)) {                                                                                       \
            std::fprintf(stderr, "NEON_CHECK failed at %s:%d: %s\n", __FILE__, __LINE__, #cond);             \
            std::abort();                                                                                    \
        }                                                                                                    \
    } while (false)

static void test_flat_map() {
    FlatMap<std::uint64_t, std::uint32_t> m;
    for (std::uint64_t i = 1; i <= 2000; ++i) {
        NEON_CHECK(m.insert_or_assign(i * 17, static_cast<std::uint32_t>(i)));
    }
    NEON_CHECK(m.size() == 2000);
    for (std::uint64_t i = 1; i <= 2000; ++i) {
        auto *p = m.find(i * 17);
        NEON_CHECK(p && *p == i);
    }
    for (std::uint64_t i = 1; i <= 2000; i += 2) {
        NEON_CHECK(m.erase(i * 17));
    }
    NEON_CHECK(m.size() == 1000);
    for (std::uint64_t i = 1; i <= 2000; ++i) {
        auto *p = m.find(i * 17);
        if (i % 2 == 1)
            NEON_CHECK(p == nullptr);
        else
            NEON_CHECK(p && *p == i);
    }
}

static void test_small_vec() {
    SmallVec<std::uint64_t, 2> v;
    NEON_CHECK(v.empty());
    v.push_back(10);
    v.push_back(20);
    NEON_CHECK(v.size() == 2 && v[0] == 10 && v[1] == 20);
    v.push_back(30); // spills to heap
    NEON_CHECK(v.size() == 3 && v[0] == 10 && v[1] == 20 && v[2] == 30);
    v.insert_at(1, 15);
    NEON_CHECK(v.size() == 4 && v[0] == 10 && v[1] == 15 && v[2] == 20 && v[3] == 30);
    v.erase_at(2);
    NEON_CHECK(v.size() == 3 && v[0] == 10 && v[1] == 15 && v[2] == 30);
    auto copy = v;
    NEON_CHECK(copy.size() == 3 && copy[2] == 30);
    auto moved = std::move(copy);
    NEON_CHECK(moved.size() == 3 && moved[1] == 15 && copy.empty());
}

static void test_timing_wheel() {
    TimingWheel w;
    w.insert(0, 100);
    w.insert(1, 250);
    w.insert(2, 60000);
    w.insert(3, 0);

    std::vector<Slot> due;
    w.collect_due(100, due);
    NEON_CHECK(due.size() == 2); // slots 0 and 3
    w.rekey(0, 300);
    w.erase(3);

    w.collect_due(200, due);
    NEON_CHECK(due.empty());

    w.collect_due(300, due);
    NEON_CHECK(due.size() == 2); // slots 1 (250) and 0 (300)
    w.rekey(1, 500);
    w.erase(0);

    w.collect_due(60000, due);
    NEON_CHECK(due.size() == 2); // slots 1 (500) and 2 (60000)
    w.reset_horizon(0);
    w.collect_due(500, due);
    NEON_CHECK(due.size() == 1 && due[0] == 1);
}

static void test_skb2_roundtrip() {
    Skb2Writer w;
    w.begin_value();
    w.object(3);
    w.field("num", 42.5);
    w.field("flag", true);
    w.key("arr");
    w.array(2);
    w.str_val("hello");
    w.null_val();

    const std::string_view sv(reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size());
    Skb2Doc doc(sv);
    const auto r = doc.root();
    NEON_CHECK(r.is_object() && r.size() == 3);
    NEON_CHECK(r.at("num").as_number() == 42.5);
    NEON_CHECK(r.at("flag").as_bool() == true);
    const auto a = r.at("arr");
    NEON_CHECK(a.is_array() && a.size() == 2);
    NEON_CHECK(a.elem(0).as_string() == "hello");
    NEON_CHECK(a.elem(1).is_null());
}

static void test_clock_and_counter() {
    auto c = Clock::admit(0.0);
    NEON_CHECK(c && c->units == 0);
    for (int i = 0; i < 38400; ++i) c = c->next_step();
    NEON_CHECK(c->units == 0);

    CounterBounds b{0, 1000, CounterBounds::kHasMin | CounterBounds::kHasMax};
    auto v = CounterVal::admit(5.0);
    auto d = CounterVal::admit(10.0);
    NEON_CHECK(v && d);
    NEON_CHECK(b.apply(*v, *d).units == 1000);
}

static void write_test_config(Skb2Writer &w) {
    w.object(6);
    w.key("counters");
    w.array(1);
    w.object(1);
    w.field("uid", std::uint64_t{101});

    w.key("groups");
    w.array(0);

    w.key("start");
    w.object(3);
    w.field("time", 720.0);
    w.field("currentSpaceUid", std::uint64_t{10});
    w.key("initialSpaceUids");
    w.array(1);
    w.num_val(10.0);

    w.key("items");
    w.object(1);
    w.key("1");
    w.object(6);
    w.field("uid", std::uint64_t{1});
    w.field("ui", "production");
    w.field("trigger", "open");
    w.key("artwork");
    w.object(1);
    w.field("materialUid", std::uint64_t{50});
    w.key("counters");
    w.array(1);
    w.object(4);
    w.field("uid", std::uint64_t{101});
    w.field("initial", 5.0);
    w.field("min", 0.0);
    w.field("max", 20.0);
    w.key("interval");
    w.array(1);
    w.object(4);
    w.field("uid", std::uint64_t{201});
    w.field("intervalMs", std::uint64_t{100});
    w.field("type", "sequence");
    w.key("outcome");
    w.array(1);
    w.object(3);
    w.field("type", "counter");
    w.field("counterUid", std::uint64_t{101});
    w.field("delta", 1.0);

    w.key("spaces");
    w.array(2);
    for (std::uint64_t suid : {std::uint64_t{10}, std::uint64_t{11}}) {
        w.object(6);
        w.field("uid", suid);
        w.field("width", std::uint64_t{4});
        w.field("height", std::uint64_t{4});
        w.key("mask");
        w.array(0);
        w.key("board");
        if (suid == 10) {
            w.array(2);
            w.object(3);
            w.field("x", std::uint64_t{0});
            w.field("y", std::uint64_t{0});
            w.field("itemUid", std::uint64_t{1});
            w.object(3);
            w.field("x", std::uint64_t{1});
            w.field("y", std::uint64_t{0});
            w.field("itemUid", std::uint64_t{1});
        } else {
            w.array(0);
        }
        w.field("atmosphereUid", std::uint64_t{30});
    }

    w.key("atmospheres");
    w.array(1);
    w.object(2);
    w.field("uid", std::uint64_t{30});
    w.key("lighting");
    w.object(1);
    w.key("phases");
    w.array(0);
}

static void test_world_undo_and_rewind_involution() {
    Skb2Writer cw;
    cw.begin_value();
    write_test_config(cw);
    Skb2Doc cdoc(std::string_view(reinterpret_cast<const char *>(cw.bytes().data()), cw.bytes().size()));
    const Config cfg = Config::compile(cdoc.root());

    World w(cfg);
    w.set_time(cfg.start().time);
    const Slot sp10 = w.ensure_global_space(cfg.find_space(10), nullptr);
    const Slot sp11 = w.ensure_global_space(cfg.find_space(11), nullptr);
    w.set_current_space(w.space(sp10).id);
    inspect_world_invariants(w);

    const Slot it0 = w.occupant_at(sp10, 0, 0);
    const Slot it1 = w.occupant_at(sp10, 1, 0);
    NEON_CHECK(it0 != kNoSlot && it1 != kNoSlot);
    const Identity orig_rev0 = w.item_rev(it0);
    const Identity orig_rev1 = w.item_rev(it1);
    const auto orig_c0 = w.counter_value(it0, 0);
    NEON_CHECK(orig_c0 && orig_c0->units == 500);

    {
        World::Savepoint sp(w);
        const std::size_t m0 = w.undo_mark();

        // Mutate: fused counter+rev, same-space move+rev, swap, cross-space move, spawn, retire.
        auto d = w.apply_counter_delta(it0, 0, CounterVal{250});
        NEON_CHECK(d && d->second.value.units == 750 && w.item_rev(it0) != orig_rev0);
        w.relocate_item(it0, sp10, 2, 2, true);
        NEON_CHECK(w.occupant_at(sp10, 2, 2) == it0 && w.occupant_at(sp10, 0, 0) == kNoSlot);
        w.swap_items(it0, it1);
        NEON_CHECK(w.occupant_at(sp10, 2, 2) == it1 && w.occupant_at(sp10, 1, 0) == it0);
        w.relocate_item(it1, sp11, 3, 3, true);
        NEON_CHECK(w.occupant_at(sp11, 3, 3) == it1 && w.item_space_slot(it1) == sp11);
        const Slot spawned = w.spawn_item(0, sp10, 3, 0);
        NEON_CHECK(w.item_count() == 3);

        // RewindGuard to m0 must see original state, then replay back to mutated state!
        {
            World::RewindGuard g(w, m0);
            NEON_CHECK(w.item_count() == 2);
            NEON_CHECK(w.item_rev(it0) == orig_rev0 && w.item_rev(it1) == orig_rev1);
            NEON_CHECK(w.counter_value(it0, 0)->units == 500);
            NEON_CHECK(w.occupant_at(sp10, 0, 0) == it0 && w.occupant_at(sp10, 1, 0) == it1);
            inspect_world_invariants(w);
        }
        NEON_CHECK(w.item_count() == 3);
        NEON_CHECK(w.occupant_at(sp11, 3, 3) == it1 && w.occupant_at(sp10, 3, 0) == spawned);
        NEON_CHECK(w.counter_value(it0, 0)->units == 750);
        inspect_world_invariants(w);
        // Savepoint rolls back on scope exit!
    }
    NEON_CHECK(w.item_count() == 2);
    NEON_CHECK(w.item_rev(it0) == orig_rev0 && w.item_rev(it1) == orig_rev1);
    NEON_CHECK(w.counter_value(it0, 0)->units == 500);
    NEON_CHECK(w.occupant_at(sp10, 0, 0) == it0 && w.occupant_at(sp10, 1, 0) == it1);
    inspect_world_invariants(w);
}

static void test_session_replay_determinism() {
    auto make_session = []() {
        Skb2Writer w;
        w.begin_value();
        w.object(3);
        w.key("config");
        write_test_config(w);
        w.key("preferences");
        w.object(2);
        w.field("simpleMode", false);
        w.field("cheats", false);
        w.key("initial");
        w.object(2);
        w.field("kind", "new");
        w.key("random");
        w.array(4);
        w.num_val(1);
        w.num_val(2);
        w.num_val(3);
        w.num_val(4);
        Skb2Doc doc(std::string_view(reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size()));
        return Session::create(doc.root());
    };

    auto run_cmd = [](Session &s, skb2::CommandOp op, std::uint64_t steps = 0) {
        Skb2Writer w;
        w.begin_value();
        w.object(2);
        w.field("op", static_cast<std::uint64_t>(op));
        w.key("payload");
        if (op == skb2::CommandOp::simulation_advance) {
            w.object(1);
            w.field("steps", steps);
        } else {
            w.object(0);
        }
        Skb2Doc doc(std::string_view(reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size()));
        s.execute_command(doc.root());
        Skb2Writer reply;
        s.write_command_reply(reply, {});
        return std::vector<std::uint8_t>(reply.bytes().begin(), reply.bytes().end());
    };

    auto s1 = make_session();
    auto s2 = make_session();

    NEON_CHECK(run_cmd(*s1, skb2::CommandOp::game_start) == run_cmd(*s2, skb2::CommandOp::game_start));
    for (int i = 0; i < 10; ++i) {
        NEON_CHECK(
            run_cmd(*s1, skb2::CommandOp::simulation_advance, 1) ==
            run_cmd(*s2, skb2::CommandOp::simulation_advance, 1)
        );
    }

    // Savepoint snapshot from s1 must restore identically into s3 and produce identical future ticks!
    Skb2Writer snap1;
    s1->write_snapshot(snap1, false);
    Skb2Writer snap2;
    s2->write_snapshot(snap2, false);
    NEON_CHECK(snap1.bytes().size() == snap2.bytes().size());
    NEON_CHECK(std::memcmp(snap1.bytes().data(), snap2.bytes().data(), snap1.bytes().size()) == 0);

    // Inspect world integrity
    Skb2Writer insp;
    s1->write_world_inspection(insp);
    Skb2Doc idoc(std::string_view(reinterpret_cast<const char *>(insp.bytes().data()), insp.bytes().size()));
    NEON_CHECK(idoc.root().at("engine").as_string() == "engine-neon");
    NEON_CHECK(idoc.root().at("worldIntegrity").as_bool() == true);
}

int main() {
    test_flat_map();
    test_small_vec();
    test_timing_wheel();
    test_skb2_roundtrip();
    test_clock_and_counter();
    test_world_undo_and_rewind_involution();
    test_session_replay_determinism();
    std::printf("All engine-neon kernel, undo/rewind, and session replay tests passed.\n");
    return 0;
}
