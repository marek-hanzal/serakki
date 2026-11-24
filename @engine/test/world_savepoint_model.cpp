// long-file: 309 lines; one seeded Board model proves slot, Counter and occupancy behavior through nested savepoints.
#include "board-location/schema/location.hpp"
#include "board/fn/occupant.hpp"
#include "check.hpp"
#include "clock/fn/set.hpp"
#include "clock/schema/clock.hpp"
#include "config/schema/config.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/fn/edit.hpp"
#include "counter/fn/find.hpp"
#include "counter/fn/has.hpp"
#include "counter/fn/value.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/schema/failure.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/fn/capture.hpp"
#include "item-handle/fn/live.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/fn/move.hpp"
#include "item/schema/items.hpp"
#include "location/schema/location.hpp"
#include "random/fn/word.hpp"
#include "random/schema/state.hpp"
#include "retirement/fn/retire.hpp"
#include "session/fn/create.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/spaces.hpp"
#include "start/schema/definition.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/pin.hpp"
#include "undo/schema/savepoint.hpp"

#include <array>
#include <cstdint>
#include <cstdio>
#include <exception>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

using serakki::definition::kNoIndex;
using serakki::slot::kNoSlot;

using serakki::config::Config;

using serakki::board::occupant;
using serakki::counter::Bounds;
using serakki::counter::Value;

using serakki::identity::Identity;
using serakki::session::Session;
using serakki::slot::Slot;
using serakki::undo::Pin;
using serakki::undo::Savepoint;

void test_world_savepoint_model(const Config &cfg) {
    struct Item {
        serakki::item::handle::ItemHandle handle{};
        Identity id = 0;
        Identity revision = 0;
        std::optional<Value> counter;
    };

    using Board = std::array<std::array<Item, 4>, 4>;

    constexpr unsigned seed = 0x5eeda11U;
    serakki::random::State random{.words = {seed, 2, 3, 4}};
    unsigned round = 0;
    unsigned step = 0;
    const char *phase = "fixture";
    const auto begin_step = [&](const char *name) {
        ++step;
        phase = name;
    };
    const auto check = [&](bool ok, const char *detail) {
        if (!ok) {
            std::fprintf(
                stderr,
                "World savepoint model seed=%#x round=%u step=%u (%s): %s\n",
                seed,
                round,
                step,
                phase,
                detail
            );
        }
        ENGINE_CHECK(ok);
    };

    try {
        auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
        auto &world = *world_owner;
        const auto &items = world.items;
        serakki::clock::set(world, cfg.start.time);
        const auto home_def = cfg.start.current_space;
        const Slot home = serakki::space::ensure_global(world, home_def.index, nullptr);
        const Identity home_id = world.spaces.rows[home].id;
        serakki::space::navigation::set_current(world, home_id);
        const serakki::definition::Index item_def = serakki::item::find(cfg.items, 2);
        constexpr serakki::uid::Uid counter_uid = 101;
        const serakki::definition::Index counter = serakki::counter::find(cfg.counters, counter_uid);
        constexpr Bounds bounds{0, 2000, serakki::counter::kHasMin | serakki::counter::kHasMax};
        check(item_def != kNoIndex && counter != kNoIndex, "missing fixture definition");

        Board live{};
        for (std::size_t x = 0; x < 2; ++x) {
            const Slot slot = occupant(world.spaces.rows[home], x, 0);
            check(slot != kNoSlot, "missing initial Item");
            const auto handle = serakki::item::handle::capture(items, slot);
            live[0][x] = {handle, items.ids[slot], items.revisions[slot], Value{5}};
        }
        // Identity issuance survives both rollback and temporary rewind.
        Identity cursor = world.identity_cursor;
        Item created{};
        Item previous{};
        const auto check_absent = [&](const Item &item) {
            check(serakki::item::find(items, item.id) == kNoSlot, "absent Item identity still resolves");
            check(!serakki::item::handle::live(items, item.handle), "absent Item handle is live");
        };
        const auto check_board = [&](const Board &expected) {
            std::uint32_t population = 0;
            bool created_visible = false;
            for (std::size_t y = 0; y < expected.size(); ++y) {
                for (std::size_t x = 0; x < expected[y].size(); ++x) {
                    const auto &item = expected[y][x];
                    const Slot slot = item.handle.slot;
                    check(occupant(world.spaces.rows[home], x, y) == slot, "Board occupancy differs");
                    if (slot == kNoSlot) {
                        continue;
                    }
                    check(serakki::item::handle::live(items, item.handle), "expected Item handle is dead");
                    check(
                        items.ids[slot] == item.id && serakki::item::find(items, item.id) == slot,
                        "Item identity differs"
                    );
                    check(items.revisions[slot] == item.revision, "Item revision differs");
                    check(
                        items.locations[slot] == serakki::board::location::Location{{x, y}, home_id},
                        "Item location differs"
                    );
                    check(
                        serakki::counter::has(items, slot, counter) == item.counter.has_value(),
                        "Counter presence differs"
                    );
                    check(serakki::counter::value(items, slot, counter) == item.counter, "Counter value differs");
                    ++population;
                    created_visible = created_visible || item.id == created.id;
                }
            }
            check(items.live_count == population, "Item count differs");
            check(world.identity_cursor == cursor, "identity cursor differs");
            if (created.handle.slot != kNoSlot && !created_visible) {
                check_absent(created);
            }
            if (previous.handle.slot != kNoSlot) {
                check_absent(previous);
            }
        };
        check_board(live);

        const auto spawn = [&](std::size_t x) {
            const Slot slot = serakki::item::create(world, item_def, home, x, 1);
            check(slot != kNoSlot && slot < items.ids.size(), "spawn returned an invalid Item slot");
            return Item{serakki::item::handle::capture(items, slot), ++cursor, ++cursor, {}};
        };

        for (; round < 32; ++round) {
            step = 0;
            const auto from_x = serakki::random::word(random) % 4;
            const auto to_x = serakki::random::word(random) % 4;
            const Value initial{100 + static_cast<std::int32_t>(serakki::random::word(random) % 400)};
            const Value delta{1 + static_cast<std::int32_t>(serakki::random::word(random) % 75)};
            const bool commit = round % 2 != 0;
            const Board before_outer = live;

            {
                Savepoint outer(world);
                const auto outer_mark = serakki::undo::mark(world.journal);
                begin_step("spawn");
                created = spawn(from_x);
                const Slot slot = created.handle.slot;
                live[1][from_x] = created;
                if (previous.handle.slot != kNoSlot) {
                    check(slot == previous.handle.slot, "settled Item slot was not reused");
                }
                check_board(live);

                const Board before_inner = live;
                {
                    Savepoint inner(world);
                    const auto inner_mark = serakki::undo::mark(world.journal);
                    const auto read_open_savepoints = [&] {
                        for (int pass = 0; pass < 3; ++pass) {
                            begin_step("rewind to inner");
                            {
                                Pin read_inner(world, inner_mark);
                                check_board(before_inner);
                                begin_step("rewind to outer");
                                {
                                    Pin read_outer(world, outer_mark);
                                    check_board(before_outer);
                                    begin_step("replay to inner");
                                }
                                check_board(before_inner);
                                begin_step("replay to draft");
                            }
                            check_board(live);
                        }
                    };

                    begin_step("add Counter");
                    serakki::counter::set(world, slot, counter_uid, counter, {initial, bounds});
                    live[1][from_x].counter = initial;
                    check_board(live);

                    begin_step("relocate");
                    serakki::item::move(world, slot, home, to_x, 2, true);
                    std::swap(live[1][from_x], live[2][to_x]);
                    live[2][to_x].revision = ++cursor;
                    check_board(live);

                    begin_step("change Counter");
                    (void)serakki::counter::change(world, slot, counter, delta);
                    live[2][to_x].counter = Value{initial.units + delta.units};
                    live[2][to_x].revision = ++cursor;
                    check_board(live);
                    read_open_savepoints();

                    begin_step("retire in inner savepoint");
                    (void)serakki::retirement::retire(world, slot, home_def.uid);
                    live[2][to_x] = {};
                    check_board(live);
                    read_open_savepoints();
                    begin_step("rollback inner");
                }
                live = before_inner;
                check_board(live);

                begin_step("add Counter after rollback");
                const Value replacement{initial.units + 700};
                serakki::counter::set(world, slot, counter_uid, counter, {replacement, bounds});
                live[1][from_x].counter = replacement;
                check_board(live);

                begin_step("change initial Item Counter after rollback");
                auto &original = live[0][0];
                const Value retained_delta{round % 4 < 2 ? 1 : -1};
                (void)serakki::counter::change(world, original.handle.slot, counter, retained_delta);
                original.counter->units += retained_delta.units;
                original.revision = ++cursor;
                check_board(live);

                begin_step("rewind outer after rollback");
                {
                    Pin read_outer(world, outer_mark);
                    check_board(before_outer);
                    begin_step("replay draft after rollback");
                }
                check_board(live);

                if (commit) {
                    begin_step("retire before commit");
                    (void)serakki::retirement::retire(world, slot, home_def.uid);
                    live[1][from_x] = {};
                    check_board(live);
                    begin_step("commit outer");
                    serakki::undo::commit(outer);
                } else {
                    begin_step("rollback outer");
                }
            }
            if (!commit) {
                live = before_outer;
            }
            check_board(live);
            previous = created;
        }

        // A slot retired on both sides of an inner rollback must enter the free list once.
        step = 0;
        begin_step("reuse settled slot");
        created = spawn(0);
        live[1][0] = created;
        check(created.handle.slot == previous.handle.slot, "settled Item slot was not reused");
        check_board(live);

        begin_step("spawn beside reused slot");
        live[1][1] = spawn(1);
        check(live[1][1].handle.slot != created.handle.slot, "live Item slot was allocated twice");
        check_board(live);
    } catch (const serakki::error::Failure &failure) {
        check(false, failure.message.c_str());
    } catch (const std::exception &error) {
        check(false, error.what());
    }
}
