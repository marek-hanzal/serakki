#include "board-location/schema/location.hpp"
#include "check.hpp"
#include "clock/fn/set.hpp"
#include "clock/schema/clock.hpp"
#include "config/fn/compile.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/fn/issue.hpp"
#include "interval/fn/schedule.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item-handle/fn/capture.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "location/schema/location.hpp"
#include "random/schema/state.hpp"
#include "session/fn/create.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "simulation/constant/step_ms.hpp"
#include "simulation/fn/step.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/writer.hpp"
#include "skb3_value.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/spaces.hpp"
#include "start/schema/definition.hpp"
#include "undo/schema/savepoint.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"

#include <cstdint>
#include <memory>
#include <span>
#include <string_view>
#include <utility>
#include <vector>

namespace wire = serakki::skb3;

using serakki::error::Failure;
using serakki::error::WireErrorCode;
using serakki::simulation::kStepMs;

using serakki::config::Config;

using serakki::item::handle::ItemHandle;
using serakki::session::Session;
using serakki::undo::Savepoint;

static Config make_schedule_config() {
    serakki::skb3::Writer writer;
    wire::writer::begin(writer, serakki::skb3::message::Kind::value);
    wire::fixture::object(writer, 3);

    wire::writer::text(writer, "items");
    wire::fixture::object(writer, 1);
    wire::writer::text(writer, "1");
    wire::fixture::object(writer, 5);
    wire::fixture::field(writer, "uid", 1U);
    wire::fixture::field(writer, "ui", "detail");
    wire::fixture::field(writer, "trigger", "open");
    wire::writer::text(writer, "artwork");
    wire::fixture::object(writer, 1);
    wire::fixture::field(writer, "materialUid", 50U);
    wire::writer::text(writer, "interval");
    wire::fixture::array(writer, 2);
    const auto write_interval = [&](std::uint32_t uid, std::uint64_t period) {
        wire::fixture::object(writer, 4);
        wire::fixture::field(writer, "uid", uid);
        wire::fixture::field(writer, "intervalMs", period);
        wire::fixture::field(writer, "type", "sequence");
        wire::writer::text(writer, "outcome");
        wire::fixture::array(writer, 0);
    };
    write_interval(3, 200);
    write_interval(2, 300);

    wire::writer::text(writer, "spaces");
    wire::fixture::array(writer, 1);
    wire::fixture::object(writer, 3);
    wire::fixture::field(writer, "uid", 10U);
    wire::fixture::field(writer, "width", 1U);
    wire::fixture::field(writer, "height", 1U);

    wire::writer::text(writer, "start");
    wire::fixture::object(writer, 3);
    wire::fixture::field(writer, "timeOfDayMs", 43'200'000U);
    wire::fixture::field(writer, "currentSpaceUid", 10U);
    wire::writer::text(writer, "initialSpaceUids");
    wire::fixture::array(writer, 1);
    wire::fixture::integer(writer, 10);

    wire::tree::Tree tree;
    wire::fixture::parse(tree, wire::writer::bytes(writer));
    return serakki::config::compile(wire::tree::root(tree));
}

void test_world_interval_credit_rollback() {
    const Config config = make_schedule_config();
    auto world_owner = serakki::session::create(std::make_unique<const Config>(config), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    const auto start_time = config.start.time;
    serakki::clock::set(world, start_time);
    const auto home = serakki::space::ensure_global(world, config.start.current_space.index, nullptr);
    const auto definition = serakki::item::find(config.items, 1);
    const auto &intervals = config.items.entries[definition].intervals.authored;
    const auto &first = intervals[0];
    const auto &second = intervals[1];
    const auto first_due = kStepMs;
    /*
     * Import the invalid phase directly because checkpoint admission rejects it before any Tick.
     */
    const auto invalid_second_due = second.period_ms + kStepMs;
    serakki::item::runtime::Deadlines deadlines;
    serakki::vector::resize(deadlines, 2);
    const auto receipts = serakki::vector::view(deadlines);
    receipts[first.receipt_slot] = first_due;
    receipts[second.receipt_slot] = invalid_second_due;
    const auto owner_id = serakki::identity::issue(world.identity_cursor);
    const auto owner = serakki::item::insert(
        world,
        owner_id,
        serakki::identity::issue(world.identity_cursor),
        0,
        definition,
        {{0, 0}, world.spaces.rows[home].id},
        home,
        false,
        {},
        true,
        std::move(deadlines)
    );
    serakki::interval::arm(world.intervals, world.items);
    world.dirty = false;

    std::vector<ItemHandle> owners;
    std::vector<std::uint32_t> due_indices;
    try {
        Savepoint transaction(world);
        const auto cutoff = serakki::simulation::begin_step(world);
        serakki::simulation::begin_intervals(world);
        serakki::interval::collect(world, cutoff, owners);
        ENGINE_CHECK(owners == std::vector{serakki::item::handle::capture(world.items, owner)});
        try {
            serakki::interval::credit(world, owner, due_indices);
        } catch (const Failure &) {
            ENGINE_CHECK(
                serakki::interval::remaining(world.items, world.header, owner, first.receipt_slot) ==
                first_due + first.period_ms
            );
            throw;
        }
        ENGINE_CHECK(false);
    } catch (const Failure &failure) {
        ENGINE_CHECK(failure.code == WireErrorCode::invalid_runtime);
    }
    ENGINE_CHECK(world.header.time == start_time && !world.dirty);
    ENGINE_CHECK(serakki::interval::remaining(world.items, world.header, owner, first.receipt_slot) == first_due);
    ENGINE_CHECK(
        serakki::interval::remaining(world.items, world.header, owner, second.receipt_slot) == invalid_second_due
    );

    Savepoint retry(world);
    const auto cutoff = serakki::simulation::begin_step(world);
    serakki::simulation::begin_intervals(world);
    serakki::interval::collect(world, cutoff, owners);
    ENGINE_CHECK(owners == std::vector{serakki::item::handle::capture(world.items, owner)});
}
