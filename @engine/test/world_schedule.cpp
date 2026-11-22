#include "skb3/service/writer.hpp"
#include "skb3-value/service/document.hpp"
#include "skb3-message/schema/kind.hpp"
#include "check.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "location/schema/location.hpp"
#include "runtime/service/runtime.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"

#include <cstdint>
#include <span>
#include <string_view>
#include <utility>
#include <vector>

using namespace neon;

using serakki::runtime::Runtime;
using serakki::runtime::undo::Savepoint;
using serakki::item::handle::ItemHandle;

static Config make_schedule_config() {
    serakki::skb3::Writer writer;
    writer.begin(serakki::skb3::message::Kind::value);
    writer.val_object(3);

    writer.val_key("items");
    writer.val_object(1);
    writer.val_key("1");
    writer.val_object(5);
    writer.val_field("uid", 1U);
    writer.val_field("ui", "detail");
    writer.val_field("trigger", "open");
    writer.val_key("artwork");
    writer.val_object(1);
    writer.val_field("materialUid", 50U);
    writer.val_key("interval");
    writer.val_array(2);
    const auto write_interval = [&](std::uint32_t uid, std::uint64_t period) {
        writer.val_object(4);
        writer.val_field("uid", uid);
        writer.val_field("intervalMs", period);
        writer.val_field("type", "sequence");
        writer.val_key("outcome");
        writer.val_array(0);
    };
    write_interval(3, 200);
    write_interval(2, 300);

    writer.val_key("spaces");
    writer.val_array(1);
    writer.val_object(3);
    writer.val_field("uid", 10U);
    writer.val_field("width", 1U);
    writer.val_field("height", 1U);

    writer.val_key("start");
    writer.val_object(3);
    writer.val_field("timeOfDayMs", 43'200'000U);
    writer.val_field("currentSpaceUid", 10U);
    writer.val_key("initialSpaceUids");
    writer.val_array(1);
    writer.val_int(10);

    const auto bytes = writer.bytes();
    serakki::skb3::value::Document document;
    document.parse_standalone(std::string_view(reinterpret_cast<const char *>(bytes.data()), bytes.size()));
    return Config::compile(document.root());
}

void test_world_interval_credit_rollback() {
    const Config config = make_schedule_config();
    Runtime world(config);
    const auto start_time = config.start().time;
    world.set_time(start_time);
    const auto home = world.ensure_global_space(config.start().current_space.idx, nullptr);
    const auto definition = config.find_item(1);
    const auto &intervals = config.item(definition).intervals;
    const auto &first = intervals[0];
    const auto &second = intervals[1];
    const auto first_due = kStepMs;
    /*
     * Import the invalid phase directly because checkpoint admission rejects it before any Tick.
     */
    const auto invalid_second_due = second.period_ms + kStepMs;
    serakki::item::runtime::Deadlines deadlines;
    deadlines.resize(2, 0);
    deadlines[first.receipt_slot] = first_due;
    deadlines[second.receipt_slot] = invalid_second_due;
    const auto owner_id = world.next_identity();
    const auto owner = world.import_item(
        owner_id, world.next_identity(), 0, definition, {{0, 0}, world.spaces()[home].id}, home,
        false, {}, true, std::move(deadlines)
    );
    world.finalize_import();
    world.clear_dirty();

    std::vector<ItemHandle> owners;
    std::vector<std::uint32_t> due_indices;
    try {
        Savepoint transaction(world);
        const auto cutoff = world.begin_step();
        world.begin_intervals();
        world.collect_due_timer_owners(cutoff, owners);
        NEON_CHECK(owners == std::vector{world.items().handle_of(owner)});
        try {
            world.credit_timer_owner(owner, due_indices);
        } catch (const Failure &) {
            NEON_CHECK(world.item_timer_remaining(owner, first.receipt_slot) == first_due + first.period_ms);
            throw;
        }
        NEON_CHECK(false);
    } catch (const Failure &failure) {
        NEON_CHECK(failure.wire_code() == WireErrorCode::invalid_runtime);
    }
    NEON_CHECK(world.time() == start_time && !world.dirty());
    NEON_CHECK(world.item_timer_remaining(owner, first.receipt_slot) == first_due);
    NEON_CHECK(world.item_timer_remaining(owner, second.receipt_slot) == invalid_second_due);

    Savepoint retry(world);
    const auto cutoff = world.begin_step();
    world.begin_intervals();
    world.collect_due_timer_owners(cutoff, owners);
    NEON_CHECK(owners == std::vector{world.items().handle_of(owner)});
}
