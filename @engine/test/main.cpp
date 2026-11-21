#include "check.hpp"
#include "config/config.hpp"
#include "kernel/clock.hpp"
#include "kernel/random.hpp"
#include "outcome/executor.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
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
#include <cstdint>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

using namespace neon;

void test_kernel();
void test_world_transactions(const Config &cfg, const Config &invalid_reset_cfg);
void test_world_indexes(const Config &cfg);
void test_session_checkpoint_replay(std::span<const std::uint8_t> config);

static Skb2Writer make_test_config(bool duplicate_reset_cell = false) {
    Skb2Writer w;
    w.begin_value();
    w.object(6);
    w.key("counters");
    w.array(1);
    w.object(1);
    w.field("uid", std::uint64_t{101});

    w.key("groups");
    w.array(2);
    for (std::uint64_t uid : {81U, 82U}) {
        w.object(1);
        w.field("uid", uid);
    }

    w.key("start");
    w.object(3);
    w.field("time", 720.0);
    w.field("currentSpaceUid", std::uint64_t{10});
    w.key("initialSpaceUids");
    w.array(1);
    w.num_val(10.0);

    w.key("items");
    w.object(2);
    w.key("1");
    w.object(8);
    w.field("uid", std::uint64_t{1});
    w.field("ui", "production");
    w.field("trigger", "open");
    w.key("artwork");
    w.object(1);
    w.field("materialUid", std::uint64_t{50});
    w.key("groups");
    w.array(1);
    w.int_val(81);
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
    w.field("intervalMs", std::uint64_t{300});
    w.field("type", "sequence");
    w.key("outcome");
    w.array(1);
    w.object(3);
    w.field("type", "counter");
    w.field("counterUid", std::uint64_t{101});
    w.field("delta", 1.0);

    w.key("production");
    w.object(1);
    w.key("lines");
    w.array(1);
    w.object(4);
    w.field("uid", 301U);
    w.field("runtimeMs", 52'200U);
    w.key("input");
    w.array(0);
    w.key("outcome");
    w.object(2);
    w.field("type", "sequence");
    w.key("outcome");
    w.array(1);
    w.object(3);
    w.field("type", "counter");
    w.field("counterUid", 101U);
    w.field("delta", -4.0);

    w.key("2");
    w.object(5);
    w.field("uid", 2U);
    w.field("ui", "production");
    w.field("trigger", "open");
    w.key("artwork");
    w.object(1);
    w.field("materialUid", 50U);
    w.key("groups");
    w.array(2);
    w.int_val(81);
    w.int_val(82);

    w.key("spaces");
    w.array(2);
    for (std::uint64_t suid : {std::uint64_t{10}, std::uint64_t{11}}) {
        const bool invalid_board = duplicate_reset_cell && suid == 11;
        w.object(6);
        w.field("uid", suid);
        w.field("width", invalid_board ? 3U : (suid == 11 ? 64U : 4U));
        w.field("height", invalid_board ? 2U : 4U);
        w.key("mask");
        if (suid == 11 && !invalid_board) {
            w.array(1);
            w.object(2);
            w.field("x", 1U);
            w.field("y", 1U);
        } else {
            w.array(0);
        }
        w.key("board");
        if (suid == 10 || invalid_board) {
            w.array(2);
            for (std::uint64_t x = 0; x < 2; ++x) {
                w.object(3);
                w.field("x", invalid_board ? std::uint64_t{1} : x);
                w.field("y", invalid_board ? 1U : 0U);
                w.field("itemUid", std::uint64_t{1});
            }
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
    return w;
}

static Config compile_test_config(const Skb2Writer &w) {
    Skb2Doc doc(std::string_view(reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size()));
    return Config::compile(doc.root());
}

static void test_outcome_stops_when_inventory_origin_is_destroyed(const Config &cfg) {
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

int main() {
    test_kernel();
    const Skb2Writer config = make_test_config();
    const Config cfg = compile_test_config(config);
    test_world_transactions(cfg, compile_test_config(make_test_config(true)));
    test_world_indexes(cfg);
    test_outcome_stops_when_inventory_origin_is_destroyed(cfg);
    test_session_checkpoint_replay(config.bytes());
    std::printf("All engine native tests passed.\n");
    return 0;
}
