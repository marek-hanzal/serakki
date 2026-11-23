// long-file: 291 lines; the native test entry builds the shared authored Config and runs every suite against it.
#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-message/schema/kind.hpp"
#include "check.hpp"
#include "board/fn/occupant.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "condition/fn/prepare.hpp"
#include "config/config.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "random/schema/state.hpp"
#include "kernel/types.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/schema/scratch.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome-plan/schema/reset.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "outcome-plan/schema/time.hpp"
#include "placement/schema/scratch.hpp"
#include "production-input/schema/scratch.hpp"
#include "record/schema/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/writer.hpp"
#include "skb3_value.hpp"
#include "definition/schema/def_ref.hpp"
#include "start/schema/definition.hpp"

#include <array>
#include <cstdint>
#include <cstdio>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

namespace wire = serakki::skb3;

using namespace neon;

using serakki::board::occupant;

using serakki::runtime::Runtime;
using serakki::runtime::undo::Savepoint;
using serakki::slot::Slot;

void test_kernel();
void test_world_transactions(const Config &cfg);
void test_world_savepoint_model(const Config &cfg);
void test_world_indexes(const Config &cfg);
void test_runtime_state_rejects_inventory_cycle(const Config &cfg);
void test_construct_rejects_invalid_config(std::span<const std::uint8_t> config);
void test_session_checkpoint_replay(std::span<const std::uint8_t> config);
void test_session_item_spawn_and_remove(std::span<const std::uint8_t> config);

struct AuthoredBoardCell {
    std::uint64_t item_uid;
    std::uint64_t x;
    std::uint64_t y;
};

static serakki::skb3::Writer make_test_config(
    std::span<const AuthoredBoardCell> unopened_board = {},
    std::int64_t extra_group_uid = 82,
    std::uint64_t group_count = 64
) {
    serakki::skb3::Writer w;
    wire::writer::begin(w, serakki::skb3::message::Kind::value);
    wire::fixture::object(w, 6);
    wire::writer::text(w, "counters");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 1);
    wire::fixture::field(w, "uid", std::uint64_t{101});

    wire::writer::text(w, "groups");
    wire::fixture::array(w, group_count);
    const auto write_group = [&](std::uint64_t uid) {
        wire::fixture::object(w, 1);
        wire::fixture::field(w, "uid", uid);
    };
    /* The populated Groups occupy the final two indices of the catalog. */
    for (std::uint64_t index = 0; index < group_count - 2; ++index) write_group(500 + index);
    write_group(81);
    write_group(82);

    wire::writer::text(w, "start");
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "timeOfDayMs", std::uint64_t{43'200'000});
    wire::fixture::field(w, "currentSpaceUid", std::uint64_t{10});
    wire::writer::text(w, "initialSpaceUids");
    wire::fixture::array(w, 1);
    wire::fixture::integer(w, 10);

    wire::writer::text(w, "items");
    wire::fixture::object(w, 2);
    wire::writer::text(w, "1");
    wire::fixture::object(w, 8);
    wire::fixture::field(w, "uid", std::uint64_t{1});
    wire::fixture::field(w, "ui", "production");
    wire::fixture::field(w, "trigger", "open");
    wire::writer::text(w, "artwork");
    wire::fixture::object(w, 1);
    wire::fixture::field(w, "materialUid", std::uint64_t{50});
    wire::writer::text(w, "groups");
    wire::fixture::array(w, 1);
    wire::fixture::integer(w, 81);
    wire::writer::text(w, "counters");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 4);
    wire::fixture::field(w, "uid", std::uint64_t{101});
    wire::fixture::field(w, "initial", 5);
    wire::fixture::field(w, "min", 0);
    wire::fixture::field(w, "max", 20);
    wire::writer::text(w, "interval");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 4);
    wire::fixture::field(w, "uid", std::uint64_t{201});
    wire::fixture::field(w, "intervalMs", std::uint64_t{300});
    wire::fixture::field(w, "type", "sequence");
    wire::writer::text(w, "outcome");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "type", "counter");
    wire::fixture::field(w, "counterUid", std::uint64_t{101});
    wire::fixture::field(w, "delta", 1);

    wire::writer::text(w, "production");
    wire::fixture::object(w, 1);
    wire::writer::text(w, "lines");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 4);
    wire::fixture::field(w, "uid", 301U);
    wire::fixture::field(w, "runtimeMs", 52'200U);
    wire::writer::text(w, "input");
    wire::fixture::array(w, 0);
    wire::writer::text(w, "outcome");
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "type", "sequence");
    wire::writer::text(w, "outcome");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "type", "counter");
    wire::fixture::field(w, "counterUid", 101U);
    wire::fixture::field(w, "delta", -4);

    wire::writer::text(w, "2");
    wire::fixture::object(w, 6);
    wire::fixture::field(w, "uid", 2U);
    wire::fixture::field(w, "ui", "production");
    wire::fixture::field(w, "trigger", "open");
    wire::writer::text(w, "artwork");
    wire::fixture::object(w, 1);
    wire::fixture::field(w, "materialUid", 50U);
    wire::writer::text(w, "groups");
    wire::fixture::array(w, 2);
    wire::fixture::integer(w, extra_group_uid);
    wire::fixture::integer(w, 81);
    wire::writer::text(w, "conditions");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "uid", 401U);
    wire::writer::text(w, "root");
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "type", "range");
    wire::fixture::field(w, "max", 0U);
    wire::writer::text(w, "query");
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "distance", "close");
    wire::writer::text(w, "selector");
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "type", "item");
    wire::fixture::field(w, "itemUid", 2U);

    wire::writer::text(w, "spaces");
    wire::fixture::array(w, 2);
    constexpr std::array home_board{AuthoredBoardCell{1, 0, 0}, AuthoredBoardCell{1, 1, 0}};
    for (std::uint64_t suid : {std::uint64_t{10}, std::uint64_t{11}}) {
        wire::fixture::object(w, 6);
        wire::fixture::field(w, "uid", suid);
        wire::fixture::field(w, "width", suid == 11 ? 64U : 4U);
        wire::fixture::field(w, "height", 4U);
        wire::writer::text(w, "mask");
        if (suid == 11) {
            wire::fixture::array(w, 1);
            wire::fixture::object(w, 2);
            wire::fixture::field(w, "x", 1U);
            wire::fixture::field(w, "y", 1U);
        } else {
            wire::fixture::array(w, 0);
        }
        wire::writer::text(w, "board");
        const auto board = suid == 10 ? std::span<const AuthoredBoardCell>{home_board} : unopened_board;
        wire::fixture::array(w, board.size());
        for (const auto &cell : board) {
            wire::fixture::object(w, 3);
            wire::fixture::field(w, "x", cell.x);
            wire::fixture::field(w, "y", cell.y);
            wire::fixture::field(w, "itemUid", cell.item_uid);
        }
        wire::fixture::field(w, "atmosphereUid", std::uint64_t{30});
    }

    wire::writer::text(w, "atmospheres");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "uid", std::uint64_t{30});
    wire::writer::text(w, "lighting");
    wire::fixture::object(w, 1);
    wire::writer::text(w, "phases");
    wire::fixture::array(w, 0);
    return w;
}

static Config compile_test_config(const serakki::skb3::Writer &writer) {
    wire::tree::Tree tree;
    wire::fixture::parse(tree, wire::writer::bytes(writer));
    return Config::compile(wire::tree::root(tree));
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

    auto condition_scratch = serakki::condition::prepare(cfg);
    serakki::production::input::Scratch input_scratch;
    serakki::outcome::plan::Scratch plan_scratch;
    serakki::placement::Scratch placement;
    serakki::outcome::Scratch outcome_scratch{condition_scratch, plan_scratch, placement};

    serakki::outcome::plan::Plan plan;
    plan.origin = world.items().location(trigger);
    plan.effects.emplace_back(serakki::outcome::plan::Reset{home_def, 0, home_def});
    plan.effects.emplace_back(serakki::outcome::plan::Time{*serakki::clock::admit(21'600'000)});

    serakki::record::Records records;
    serakki::random::State random{.words = {1, 2, 3, 4}};
    Savepoint transaction(world);
    NEON_CHECK(serakki::outcome::apply(world, records, plan, random, outcome_scratch, input_scratch));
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
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(duplicate_cell)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(disabled_cell)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(outside_board)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(missing_item)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config({}, 999)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config({}, 81)));
    const auto excess_groups = make_test_config({}, 82, 65);
    test_construct_rejects_invalid_config(wire::writer::bytes(excess_groups));
    const serakki::skb3::Writer config = make_test_config();
    const Config cfg = compile_test_config(config);
    test_world_transactions(cfg);
    test_world_savepoint_model(cfg);
    test_world_indexes(cfg);
    test_runtime_state_rejects_inventory_cycle(cfg);
    test_outcome_stops_when_inventory_origin_is_destroyed(cfg);
    test_session_checkpoint_replay(wire::writer::bytes(config));
    test_session_item_spawn_and_remove(wire::writer::bytes(config));
    std::printf("All engine native tests passed.\n");
    return 0;
}
