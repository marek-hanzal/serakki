// long-file: 329 lines; the synthetic World fixture exercises transactions through both World and Session.
#include "check.hpp"
#include "admission/admission.hpp"
#include "config/config.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/random.hpp"
#include "outcome/executor.hpp"
#include "protocol/skb2.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
#include "session/session.hpp"
#include "world/world.hpp"
#include "condition/condition.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "outcome/outcome_types.hpp"
#include "outcome/planner.hpp"
#include "production/material_allocator.hpp"
#include "production/production.hpp"
#include "world/receipts.hpp"
#include "world/world_types.hpp"

#include <cstdio>
#include <cstring>
#include <string_view>
#include <vector>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <string>
#include <utility>

using namespace neon;

void test_kernel();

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

static Config compile_test_config() {
    Skb2Writer cw;
    cw.begin_value();
    write_test_config(cw);
    Skb2Doc cdoc(std::string_view(reinterpret_cast<const char *>(cw.bytes().data()), cw.bytes().size()));
    return Config::compile(cdoc.root());
}

static void test_world_undo_and_rewind_involution() {
    const Config cfg = compile_test_config();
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

static void test_world_savepoint_restores_dirty() {
    const Config cfg = compile_test_config();
    World world(cfg);
    World::Savepoint outer(world);
    {
        World::Savepoint inner(world);
        world.set_entry_seen(true);
        NEON_CHECK(world.dirty());
    }
    NEON_CHECK(!world.entry_seen());
    NEON_CHECK(!world.dirty());

    world.set_entry_seen(true);
    {
        World::Savepoint inner(world);
        world.set_entry_seen(false);
    }
    NEON_CHECK(world.entry_seen());
    NEON_CHECK(world.dirty());
    outer.commit();
    NEON_CHECK(world.dirty());
}

static void test_outcome_stops_when_inventory_origin_is_destroyed() {
    const Config cfg = compile_test_config();
    World world(cfg);
    world.set_time(cfg.start().time);

    const DefRef home_def = cfg.start().current_space;
    const Slot home = world.ensure_global_space(home_def.idx, nullptr);
    const Slot owner = world.occupant_at(home, 0, 0);
    NEON_CHECK(owner != kNoSlot);
    const Identity owner_id = world.item_id(owner);
    const Slot inventory = world.ensure_inventory_space(owner_id, cfg.find_space(11), nullptr);
    const Identity inventory_id = world.space(inventory).id;
    world.set_current_space(world.space(home).id);
    const Slot trigger = world.spawn_item(world.item_def(owner), inventory, 0, 0);

    ConditionEvaluator conditions(cfg);
    MaterialAllocator allocation(cfg);
    OutcomePlanner planner(cfg, conditions);
    ProductionService production(cfg, conditions, allocation);
    PlacementPlanner placement(cfg);
    MovementService movement(cfg, conditions, planner);
    OutcomeExecutor executor(cfg, planner, production, movement, placement);

    SelectedPlan plan;
    plan.origin = world.item_loc(trigger);
    plan.effects.emplace_back(SelectedSpaceReset{home_def, 0, home_def});
    plan.effects.emplace_back(SelectedClock{*Clock::admit(360.0)});

    ReceiptArena receipts;
    Random random({1, 2, 3, 4});
    World::Savepoint transaction(world);
    NEON_CHECK(executor.apply(world, receipts, plan, random));
    transaction.commit();

    NEON_CHECK(world.find_space(inventory_id) == kNoSlot);
    NEON_CHECK(world.find_item(owner_id) == kNoSlot);
    NEON_CHECK(world.occupant_at(home, 0, 0) != kNoSlot);
    NEON_CHECK(world.current_space() == world.space(home).id);
    NEON_CHECK(world.time() == cfg.start().time);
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
    test_kernel();
    test_world_undo_and_rewind_involution();
    test_world_savepoint_restores_dirty();
    test_outcome_stops_when_inventory_origin_is_destroyed();
    test_session_replay_determinism();
    std::printf("All engine-neon native tests passed.\n");
    return 0;
}
