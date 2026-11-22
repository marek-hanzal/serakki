// long-file: 276 lines; the native test entry builds the shared authored Config and runs every suite against it.
#include "skb3/service/writer.hpp"
#include "skb3-value/service/document.hpp"
#include "skb3-message/schema/kind.hpp"
#include "check.hpp"
#include "board/fn/occupant.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/clock.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "outcome/executor.hpp"
#include "outcome/outcome_types.hpp"
#include "outcome/planner.hpp"
#include "production/material_allocator.hpp"
#include "production/production.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"

#include <array>
#include <cstdint>
#include <cstdio>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

using namespace neon;

using serakki::board::occupant;

using serakki::runtime::Runtime;
using serakki::runtime::undo::Savepoint;
using serakki::slot::Slot;

void test_kernel();
void test_world_transactions(const Config &cfg);
void test_world_savepoint_model(const Config &cfg);
void test_world_indexes(const Config &cfg);
void test_construct_rejects_invalid_config(std::span<const std::uint8_t> config);
void test_session_checkpoint_replay(std::span<const std::uint8_t> config);
void test_session_item_spawn_and_remove(std::span<const std::uint8_t> config);

struct AuthoredBoardCell {
    std::uint64_t item_uid;
    std::uint64_t x;
    std::uint64_t y;
};

static serakki::skb3::Writer make_test_config(std::span<const AuthoredBoardCell> unopened_board = {},
                                  std::int64_t extra_group_uid = 82) {
    serakki::skb3::Writer w;
    w.begin(serakki::skb3::message::Kind::value);
    w.val_object(6);
    w.val_key("counters");
    w.val_array(1);
    w.val_object(1);
    w.val_field("uid", std::uint64_t{101});

    w.val_key("groups");
    w.val_array(65);
    const auto write_group = [&](std::uint64_t uid) {
        w.val_object(1);
        w.val_field("uid", uid);
    };
    /* The populated Groups straddle the 64-bit membership mask boundary. */
    for (std::uint64_t index = 0; index < 63; ++index) write_group(500 + index);
    write_group(81);
    write_group(82);

    w.val_key("start");
    w.val_object(3);
    w.val_field("timeOfDayMs", std::uint64_t{43'200'000});
    w.val_field("currentSpaceUid", std::uint64_t{10});
    w.val_key("initialSpaceUids");
    w.val_array(1);
    w.val_int(10);

    w.val_key("items");
    w.val_object(2);
    w.val_key("1");
    w.val_object(8);
    w.val_field("uid", std::uint64_t{1});
    w.val_field("ui", "production");
    w.val_field("trigger", "open");
    w.val_key("artwork");
    w.val_object(1);
    w.val_field("materialUid", std::uint64_t{50});
    w.val_key("groups");
    w.val_array(1);
    w.val_int(81);
    w.val_key("counters");
    w.val_array(1);
    w.val_object(4);
    w.val_field("uid", std::uint64_t{101});
    w.val_field("initial", 5);
    w.val_field("min", 0);
    w.val_field("max", 20);
    w.val_key("interval");
    w.val_array(1);
    w.val_object(4);
    w.val_field("uid", std::uint64_t{201});
    w.val_field("intervalMs", std::uint64_t{300});
    w.val_field("type", "sequence");
    w.val_key("outcome");
    w.val_array(1);
    w.val_object(3);
    w.val_field("type", "counter");
    w.val_field("counterUid", std::uint64_t{101});
    w.val_field("delta", 1);

    w.val_key("production");
    w.val_object(1);
    w.val_key("lines");
    w.val_array(1);
    w.val_object(4);
    w.val_field("uid", 301U);
    w.val_field("runtimeMs", 52'200U);
    w.val_key("input");
    w.val_array(0);
    w.val_key("outcome");
    w.val_object(2);
    w.val_field("type", "sequence");
    w.val_key("outcome");
    w.val_array(1);
    w.val_object(3);
    w.val_field("type", "counter");
    w.val_field("counterUid", 101U);
    w.val_field("delta", -4);

    w.val_key("2");
    w.val_object(6);
    w.val_field("uid", 2U);
    w.val_field("ui", "production");
    w.val_field("trigger", "open");
    w.val_key("artwork");
    w.val_object(1);
    w.val_field("materialUid", 50U);
    w.val_key("groups");
    w.val_array(2);
    w.val_int(extra_group_uid);
    w.val_int(81);
    w.val_key("conditions");
    w.val_array(1);
    w.val_object(2);
    w.val_field("uid", 401U);
    w.val_key("root");
    w.val_object(3);
    w.val_field("type", "range");
    w.val_field("max", 0U);
    w.val_key("query");
    w.val_object(2);
    w.val_field("distance", "close");
    w.val_key("selector");
    w.val_object(2);
    w.val_field("type", "item");
    w.val_field("itemUid", 2U);

    w.val_key("spaces");
    w.val_array(2);
    constexpr std::array home_board{AuthoredBoardCell{1, 0, 0}, AuthoredBoardCell{1, 1, 0}};
    for (std::uint64_t suid : {std::uint64_t{10}, std::uint64_t{11}}) {
        w.val_object(6);
        w.val_field("uid", suid);
        w.val_field("width", suid == 11 ? 64U : 4U);
        w.val_field("height", 4U);
        w.val_key("mask");
        if (suid == 11) {
            w.val_array(1);
            w.val_object(2);
            w.val_field("x", 1U);
            w.val_field("y", 1U);
        } else {
            w.val_array(0);
        }
        w.val_key("board");
        const auto board = suid == 10 ? std::span<const AuthoredBoardCell>{home_board} : unopened_board;
        w.val_array(board.size());
        for (const auto &cell : board) {
            w.val_object(3);
            w.val_field("x", cell.x);
            w.val_field("y", cell.y);
            w.val_field("itemUid", cell.item_uid);
        }
        w.val_field("atmosphereUid", std::uint64_t{30});
    }

    w.val_key("atmospheres");
    w.val_array(1);
    w.val_object(2);
    w.val_field("uid", std::uint64_t{30});
    w.val_key("lighting");
    w.val_object(1);
    w.val_key("phases");
    w.val_array(0);
    return w;
}

static Config compile_test_config(const serakki::skb3::Writer &w) {
    serakki::skb3::value::Document doc;
    doc.parse_standalone(std::string_view(reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size()));
    return Config::compile(doc.root());
}

static void test_outcome_stops_when_inventory_origin_is_destroyed(const Config &cfg) {
    Runtime world(cfg);
    world.set_time(cfg.start().time);

    const DefRef home_def = cfg.start().current_space;
    const Slot home = world.ensure_global_space(home_def.idx, nullptr);
    const Slot owner = occupant(world.spaces()[home], 0, 0);
    NEON_CHECK(owner != kNoSlot);
    const serakki::identity::Identity owner_id = world.items().id(owner);
    const Slot inventory = world.ensure_inventory_space(owner_id, cfg.find_space(11), nullptr);
    const serakki::identity::Identity inventory_id = world.spaces()[inventory].id;
    world.set_current_space(world.spaces()[home].id);
    const Slot trigger = world.spawn_item(world.items().definition_index(owner), inventory, 0, 0);

    ConditionEvaluator conditions(cfg);
    MaterialAllocator allocation(cfg);
    OutcomePlanner planner(cfg, conditions);
    ProductionService production(cfg, conditions, allocation);
    PlacementPlanner placement(cfg);
    MovementService movement(cfg, conditions, planner);
    OutcomeExecutor executor(cfg, planner, production, movement, placement);

    SelectedPlan plan;
    plan.origin = world.items().location(trigger);
    plan.effects.emplace_back(SelectedSpaceReset{home_def, 0, home_def});
    plan.effects.emplace_back(SelectedClock{*Clock::admit_integer(21'600'000)});

    serakki::record::Records records;
    serakki::random::RandomService random({1, 2, 3, 4});
    Savepoint transaction(world);
    NEON_CHECK(executor.apply(world, records, plan, random));
    transaction.commit();

    NEON_CHECK(world.spaces().find(inventory_id) == kNoSlot);
    NEON_CHECK(world.items().find(owner_id) == kNoSlot);
    NEON_CHECK(occupant(world.spaces()[home], 0, 0) != kNoSlot);
    NEON_CHECK(world.current_space() == world.spaces()[home].id);
    NEON_CHECK(world.time() == cfg.start().time);
}

int main() {
    test_kernel();
    const std::array duplicate_cell{AuthoredBoardCell{1, 0, 0}, AuthoredBoardCell{2, 0, 0}};
    const std::array disabled_cell{AuthoredBoardCell{1, 1, 1}};
    const std::array outside_board{AuthoredBoardCell{1, 64, 0}};
    const std::array missing_item{AuthoredBoardCell{99, 0, 0}};
    test_construct_rejects_invalid_config(make_test_config(duplicate_cell).bytes());
    test_construct_rejects_invalid_config(make_test_config(disabled_cell).bytes());
    test_construct_rejects_invalid_config(make_test_config(outside_board).bytes());
    test_construct_rejects_invalid_config(make_test_config(missing_item).bytes());
    test_construct_rejects_invalid_config(make_test_config({}, 999).bytes());
    test_construct_rejects_invalid_config(make_test_config({}, 81).bytes());
    const serakki::skb3::Writer config = make_test_config();
    const Config cfg = compile_test_config(config);
    test_world_transactions(cfg);
    test_world_savepoint_model(cfg);
    test_world_indexes(cfg);
    test_outcome_stops_when_inventory_origin_is_destroyed(cfg);
    test_session_checkpoint_replay(config.bytes());
    test_session_item_spawn_and_remove(config.bytes());
    std::printf("All engine native tests passed.\n");
    return 0;
}
