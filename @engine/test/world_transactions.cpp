// long-file: 471 lines; World transaction tests check that savepoints and rewind preserve canonical state, scheduling and ownership indexes.
#include "atmosphere/fn/override.hpp"
#include "clock/fn/set.hpp"
#include "counter/fn/edit.hpp"
#include "interval/fn/schedule.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/fn/move.hpp"
#include "retirement/fn/retire.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-reset/fn/replace.hpp"
#include "space/fn/lifecycle.hpp"
#include "undo/fn/journal.hpp"
#include "undo/fn/reconcile.hpp"
#include "check.hpp"
#include "space/fn/find.hpp"
#include "item/fn/find.hpp"
#include "board/fn/occupant.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "slot/schema/slot_count.hpp"
#include "undo/schema/savepoint.hpp"
#include "undo/schema/pin.hpp"
#include "undo/schema/marks.hpp"
#include "undo/schema/mark.hpp"
#include "condition/fn/prepare.hpp"
#include "config/schema/config.hpp"
#include "counter/fn/value.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "clock/schema/clock.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "random/schema/state.hpp"
#include "definition/schema/index.hpp"
#include "integer/constant/max_safe.hpp"
#include "outcome/schema/scratch.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
#include "production-input/schema/scratch.hpp"
#include "simulation/fn/advance.hpp"
#include "simulation/schema/scratch.hpp"
#include "session-index/fn/validate.hpp"
#include "session-state/fn/capture.hpp"
#include "session-state/fn/validate.hpp"
#include "session-state/schema/state.hpp"
#include "record/fn/clear.hpp"
#include "record/schema/records.hpp"
#include "session/fn/create.hpp"
#include "session/schema/session.hpp"
#include "item-state/schema/item_state.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "retirement/schema/report.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space/schema/spaces.hpp"
#include "item/schema/items.hpp"
#include "definition/schema/reference.hpp"
#include "start/schema/definition.hpp"
#include "session/schema/header.hpp"

#include <memory>
#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

using serakki::slot::kNoSlot;
using serakki::integer::kMaxSafe;
using serakki::error::Failure;
using serakki::error::WireErrorCode;

using serakki::config::Config;

using serakki::board::occupant;
using serakki::clock::Clock;
using serakki::counter::Bounds;
using serakki::counter::Value;

using serakki::session::Session;
using serakki::undo::Pin;
using serakki::undo::Savepoint;
using serakki::identity::Identity;
using serakki::slot::Slot;
using serakki::random::State;

void test_world_interval_credit_rollback();

static void inspect(const Session &world) {
    serakki::session::state::validate(serakki::session::state::capture(world), *world.config);
    serakki::session::index::validate(world);
}

static void test_world_undo_and_rewind_involution(const Config &cfg) {
    auto w_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &w = *w_owner;
    serakki::clock::set(w, cfg.start.time);
    const Slot sp10 = serakki::space::ensure_global(w, serakki::space::find(cfg.spaces, 10), nullptr);
    const Slot sp11 = serakki::space::ensure_global(w, serakki::space::find(cfg.spaces, 11), nullptr);
    serakki::space::navigation::set_current(w, w.spaces.rows[sp10].id);
    inspect(w);

    const Slot it0 = occupant(w.spaces.rows[sp10], 0, 0);
    const Slot it1 = occupant(w.spaces.rows[sp10], 1, 0);
    ENGINE_CHECK(it0 != kNoSlot && it1 != kNoSlot);
    const Identity orig_rev0 = w.items.revisions[it0];
    const Identity orig_rev1 = w.items.revisions[it1];
    const auto orig_c0 = serakki::counter::current(w.items, it0, 0);
    ENGINE_CHECK(orig_c0 && orig_c0->value.units == 5);
    const serakki::counter::state::CounterState transferred{
        Value{9}, Bounds{2, 12, orig_c0->bounds.mask}
    };

    {
        Savepoint sp(w);
        const serakki::undo::Mark m0 = serakki::undo::mark(w.journal);

        auto d = serakki::counter::change(w, it0, 0, Value{2});
        ENGINE_CHECK(d && d->second.value.units == 7 && w.items.revisions[it0] != orig_rev0);
        const Identity delta_rev = w.items.revisions[it0];
        const serakki::undo::Mark before_transfer = serakki::undo::mark(w.journal);
        serakki::counter::set(w, it0, 101, 0, transferred);
        ENGINE_CHECK(serakki::counter::current(w.items, it0, 0) == transferred && w.items.revisions[it0] == delta_rev);
        {
            Pin transfer_pin(w, before_transfer);
            ENGINE_CHECK(serakki::counter::current(w.items, it0, 0) == d->second && w.items.revisions[it0] == delta_rev);
        }
        serakki::item::move(w, it0, sp10, 2, 2, true);
        ENGINE_CHECK(occupant(w.spaces.rows[sp10], 2, 2) == it0 && occupant(w.spaces.rows[sp10], 0, 0) == kNoSlot);
        const Identity before_swap = w.identity_cursor;
        serakki::item::swap(w, it0, it1);
        ENGINE_CHECK(occupant(w.spaces.rows[sp10], 2, 2) == it1 && occupant(w.spaces.rows[sp10], 1, 0) == it0);
        ENGINE_CHECK(w.items.revisions[it0] == before_swap + 1 && w.items.revisions[it1] == before_swap + 2);
        serakki::item::move(w, it1, sp11, 3, 3, true);
        ENGINE_CHECK(occupant(w.spaces.rows[sp11], 3, 3) == it1 && w.items.space_slots[it1] == sp11);
        const Identity draft_rev1 = w.items.revisions[it1];
        const Slot spawned = serakki::item::create(w, 0, sp10, 3, 0);
        ENGINE_CHECK(w.items.live_count == 3);

        {
            Pin entry_pin(w, m0);
            ENGINE_CHECK(w.items.live_count == 2);
            ENGINE_CHECK(w.items.revisions[it0] == orig_rev0 && w.items.revisions[it1] == orig_rev1);
            ENGINE_CHECK(serakki::counter::current(w.items, it0, 0) == orig_c0);
            ENGINE_CHECK(occupant(w.spaces.rows[sp10], 0, 0) == it0 && occupant(w.spaces.rows[sp10], 1, 0) == it1);
            inspect(w);
        }
        ENGINE_CHECK(w.items.live_count == 3);
        ENGINE_CHECK(occupant(w.spaces.rows[sp11], 3, 3) == it1 && occupant(w.spaces.rows[sp10], 3, 0) == spawned);
        ENGINE_CHECK(w.items.revisions[it0] == before_swap + 1 && w.items.revisions[it1] == draft_rev1);
        ENGINE_CHECK(serakki::counter::current(w.items, it0, 0) == transferred);
        inspect(w);
    }
    ENGINE_CHECK(w.items.live_count == 2);
    ENGINE_CHECK(w.items.revisions[it0] == orig_rev0 && w.items.revisions[it1] == orig_rev1);
    ENGINE_CHECK(serakki::counter::current(w.items, it0, 0) == orig_c0);
    ENGINE_CHECK(occupant(w.spaces.rows[sp10], 0, 0) == it0 && occupant(w.spaces.rows[sp10], 1, 0) == it1);
    inspect(w);
}

static void test_world_savepoint_restores_dirty(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    Savepoint outer(world);
    {
        Savepoint inner(world);
        serakki::clock::set(world, Clock{1});
        ENGINE_CHECK(world.dirty);
    }
    ENGINE_CHECK(world.header.time == Clock{});
    ENGINE_CHECK(!world.dirty);

    serakki::clock::set(world, Clock{1});
    {
        Savepoint inner(world);
        serakki::clock::set(world, Clock{2});
    }
    ENGINE_CHECK(world.header.time == Clock{1});
    ENGINE_CHECK(world.dirty);
    serakki::undo::commit(outer);
    ENGINE_CHECK(world.dirty);
}

static void test_world_swap_exhausted_revisions_preserves_board(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);
    const serakki::definition::Reference home_def = cfg.start.current_space;
    const Slot home = serakki::space::ensure_global(world, home_def.index, nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    world.dirty = false;

    const Slot a = occupant(world.spaces.rows[home], 0, 0);
    const Slot b = occupant(world.spaces.rows[home], 1, 0);
    ENGINE_CHECK(a != kNoSlot && b != kNoSlot);
    const Identity rev_a = world.items.revisions[a];
    const Identity rev_b = world.items.revisions[b];
    world.identity_cursor = kMaxSafe - 1;

    bool draft_untouched;
    {
        Savepoint tx(world);
        const serakki::undo::Mark before = serakki::undo::mark(world.journal);
        try {
            serakki::item::swap(world, a, b);
            ENGINE_CHECK(false);
        } catch (const Failure &failure) {
            ENGINE_CHECK(failure.code == WireErrorCode::invalid_runtime);
        }
        draft_untouched = serakki::undo::mark(world.journal) == before && !world.dirty;
    }
    ENGINE_CHECK(world.identity_cursor == kMaxSafe);
    ENGINE_CHECK(world.items.revisions[a] == rev_a && world.items.revisions[b] == rev_b);
    ENGINE_CHECK(occupant(world.spaces.rows[home], 0, 0) == a && occupant(world.spaces.rows[home], 1, 0) == b);
    ENGINE_CHECK(draft_untouched);
    inspect(world);
}

static void test_world_reset_rollback_preserves_board_index(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);
    const serakki::definition::Reference home_def = cfg.start.current_space;
    const serakki::definition::Index remote_def = serakki::space::find(cfg.spaces, 11);
    const Slot home = serakki::space::ensure_global(world, home_def.index, nullptr);
    const Slot remote = serakki::space::ensure_global(world, remote_def, nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    const serakki::definition::Index item_def = serakki::item::find(cfg.items, 1);
    const Slot original = serakki::item::create(world, item_def, remote, 63, 3);
    const Identity original_id = world.items.ids[original];
    world.dirty = false;

    const auto check_original_board = [&] {
        ENGINE_CHECK(serakki::space::address::find(world.spaces.by_address, {0, 11}) == remote);
        const auto &board = world.spaces.rows[remote];
        ENGINE_CHECK(board.active_def == remote_def && board.width == 64 && board.height == 4);
        ENGINE_CHECK(board.item_count == 1 && board.empty_count == 254);
        ENGINE_CHECK(
            serakki::item::find(world.items, original_id) == original &&
            occupant(world.spaces.rows[remote], 63, 3) == original
        );
        ENGINE_CHECK(board.cell_defs.back() == item_def && board.occupied_rows[3] == (std::uint64_t{1} << 63));
        inspect(world);
    };

    Identity reset_cursor = 0;
    {
        Savepoint tx(world);
        const serakki::undo::Mark before = serakki::undo::mark(world.journal);
        serakki::record::Records records;
        serakki::space::reset::replace(world, remote, home_def.index, records, home_def.uid);
        const Slot first = occupant(world.spaces.rows[remote], 0, 0);
        const Slot second = occupant(world.spaces.rows[remote], 1, 0);
        ENGINE_CHECK(first != kNoSlot && second != kNoSlot && first != second);
        const auto check_reset_board = [&] {
            ENGINE_CHECK(
                serakki::space::address::find(world.spaces.by_address, {0, 11}) == remote &&
                serakki::space::address::find(world.spaces.by_address, {0, home_def.uid}) == home
            );
            const auto &board = world.spaces.rows[remote];
            ENGINE_CHECK(board.active_def == home_def.index && board.width == 4 && board.height == 4);
            ENGINE_CHECK(board.item_count == 2 && board.empty_count == 14);
            ENGINE_CHECK(board.cells[0] == first && board.cells[1] == second);
            ENGINE_CHECK(board.cell_defs[0] == item_def && board.cell_defs[1] == item_def);
            ENGINE_CHECK(board.occupied_rows[0] == 3 && board.occupied_rows[3] == 0);
            ENGINE_CHECK(serakki::item::find(world.items, original_id) == kNoSlot);
            inspect(world);
        };
        check_reset_board();
        {
            Pin earlier_pin(world, before);
            check_original_board();
        }
        check_reset_board();
        reset_cursor = world.identity_cursor;
    }
    ENGINE_CHECK(!world.dirty && world.identity_cursor == reset_cursor);
    check_original_board();

    Savepoint next(world);
    const Slot added = serakki::item::create(world, item_def, remote, 62, 3);
    ENGINE_CHECK(occupant(world.spaces.rows[remote], 62, 3) == added && world.spaces.rows[remote].empty_count == 253);
    ENGINE_CHECK(world.items.ids[added] > reset_cursor && world.items.revisions[added] > reset_cursor);
    serakki::undo::commit(next);
    inspect(world);
}

static void test_world_repeated_rewind_and_nested_rollback_bound_snapshots(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);
    const serakki::definition::Index sp10_def = serakki::space::find(cfg.spaces, 10);
    const serakki::definition::Index sp11_def = serakki::space::find(cfg.spaces, 11);
    const Slot home = serakki::space::ensure_global(world, sp10_def, nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    const Slot existing = occupant(world.spaces.rows[home], 0, 0);
    ENGINE_CHECK(existing != kNoSlot);
    (void)serakki::space::ensure_inventory(world, world.items.ids[existing], sp11_def, nullptr);
    inspect(world);

    {
        Savepoint outer(world);
        const serakki::undo::Mark m0 = serakki::undo::mark(world.journal);
        const Slot created = serakki::item::create(world, 0, home, 2, 0);
        const Slot inv = serakki::space::ensure_inventory(world, world.items.ids[created], sp11_def, nullptr);
        const Slot child = serakki::item::create(world, 0, inv, 0, 0);
        ENGINE_CHECK(child != kNoSlot);
        const serakki::undo::Mark mid = serakki::undo::mark(world.journal);
        (void)serakki::retirement::retire(world, existing, 10);

        const serakki::undo::Marks wm_before = serakki::undo::watermarks(world.journal);
        const serakki::slot::SlotCount deferred_before = serakki::undo::deferred(world);

        for (int i = 0; i < 64; ++i) {
            Pin middle_pin(world, mid);
            ENGINE_CHECK(serakki::item::find(world.items, world.items.ids[created]) == created);
            {
                Pin entry_pin(world, m0);
                ENGINE_CHECK(world.items.live_count == 2);
                ENGINE_CHECK(world.spaces.live_count == 2);
            }
            ENGINE_CHECK(world.items.live_count == 4);
        }
        const serakki::undo::Marks wm_after = serakki::undo::watermarks(world.journal);
        ENGINE_CHECK(wm_after.log == wm_before.log);
        ENGINE_CHECK(wm_after.headers == wm_before.headers);
        ENGINE_CHECK(wm_after.atmospheres == wm_before.atmospheres);
        ENGINE_CHECK(wm_after.items == wm_before.items);
        ENGINE_CHECK(wm_after.spaces == wm_before.spaces);
        ENGINE_CHECK(wm_after.jobs == wm_before.jobs);
        ENGINE_CHECK(wm_after.moves == wm_before.moves);
        ENGINE_CHECK(wm_after.counter_adds == wm_before.counter_adds);
        ENGINE_CHECK(serakki::undo::deferred(world) == deferred_before);
        inspect(world);

        // Nested savepoint rollback must truncate all side snapshot buffers back to entry watermarks.
        {
            Savepoint inner(world);
            const Slot extra = serakki::item::create(world, 0, home, 3, 0);
            (void)serakki::space::ensure_inventory(world, world.items.ids[extra], sp11_def, nullptr);
            serakki::clock::set(world, Clock{3});
            serakki::atmosphere::install(world, home, 0, std::nullopt);
            (void)serakki::retirement::retire(world, created, 10);
            ENGINE_CHECK(serakki::undo::watermarks(world.journal).items > wm_before.items);
            ENGINE_CHECK(serakki::undo::watermarks(world.journal).spaces > wm_before.spaces);
        }
        const serakki::undo::Marks wm_nested = serakki::undo::watermarks(world.journal);
        ENGINE_CHECK(wm_nested.log == wm_before.log);
        ENGINE_CHECK(wm_nested.headers == wm_before.headers);
        ENGINE_CHECK(wm_nested.atmospheres == wm_before.atmospheres);
        ENGINE_CHECK(wm_nested.items == wm_before.items);
        ENGINE_CHECK(wm_nested.spaces == wm_before.spaces);
        ENGINE_CHECK(wm_nested.jobs == wm_before.jobs);
        ENGINE_CHECK(wm_nested.moves == wm_before.moves);
        ENGINE_CHECK(wm_nested.counter_adds == wm_before.counter_adds);
        inspect(world);
    }
    ENGINE_CHECK(world.items.live_count == 2);
    ENGINE_CHECK(world.spaces.live_count == 2);
    inspect(world);
}

static void test_world_multi_step_advance_rollback_restores_schedule(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);
    const Slot home = serakki::space::ensure_global(world, serakki::space::find(cfg.spaces, 10), nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    const Slot it0 = occupant(world.spaces.rows[home], 0, 0);
    const Slot it1 = occupant(world.spaces.rows[home], 1, 0);
    ENGINE_CHECK(it0 != kNoSlot && it1 != kNoSlot);
    const Clock start_time = world.header.time;
    const auto start_c0 = serakki::counter::value(world.items, it0, 0);
    const std::uint64_t start_rem0 = serakki::interval::remaining(world.items, world.header, it0, 0);

    auto condition_scratch = serakki::condition::prepare(cfg);
    serakki::production::input::Scratch input_scratch;
    serakki::outcome::plan::Scratch plan_scratch;
    serakki::placement::Scratch placement;
    serakki::outcome::Scratch outcome_scratch{condition_scratch, plan_scratch, placement};
    serakki::simulation::Scratch simulation_scratch;
    serakki::record::Records records;

    std::int32_t expected_after_15 = 0;
    {
        Savepoint tx(world);
        State rng{.words = {1, 2, 3, 4}};
        serakki::simulation::advance(world, records, rng, 15, simulation_scratch, outcome_scratch, input_scratch);
        ENGINE_CHECK(world.header.time != start_time);
        const auto c_mid = serakki::counter::value(world.items, it0, 0);
        ENGINE_CHECK(c_mid && c_mid->units > start_c0->units);
        expected_after_15 = c_mid->units;
    }
    ENGINE_CHECK(world.header.time == start_time);
    ENGINE_CHECK(serakki::counter::value(world.items, it0, 0) == start_c0);
    ENGINE_CHECK(serakki::interval::remaining(world.items, world.header, it0, 0) == start_rem0);
    inspect(world);

    // Re-running the same 15 steps after rollback must fire timers identically.
    {
        Savepoint tx(world);
        State rng{.words = {1, 2, 3, 4}};
        serakki::record::clear(records);
        serakki::simulation::advance(world, records, rng, 15, simulation_scratch, outcome_scratch, input_scratch);
        const auto c_re = serakki::counter::value(world.items, it0, 0);
        ENGINE_CHECK(c_re && c_re->units == expected_after_15);
        serakki::undo::commit(tx);
    }
    inspect(world);
}

static void test_world_inventory_tree_retire_and_owner_index(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);
    const serakki::definition::Index sp10_def = serakki::space::find(cfg.spaces, 10);
    const serakki::definition::Index sp11_def = serakki::space::find(cfg.spaces, 11);
    const Slot home = serakki::space::ensure_global(world, sp10_def, nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);

    const Slot root = occupant(world.spaces.rows[home], 0, 0);
    const Slot bystander = occupant(world.spaces.rows[home], 1, 0);
    const Slot root_inv_a = serakki::space::ensure_inventory(world, world.items.ids[root], sp11_def, nullptr);
    const Slot root_inv_b = serakki::space::ensure_inventory(world, world.items.ids[root], sp10_def, nullptr);
    const Slot bystander_inv = serakki::space::ensure_inventory(world, world.items.ids[bystander], sp11_def, nullptr);
    const Slot child_a = serakki::item::create(world, 0, root_inv_a, 0, 0);
    const Slot nested_inv = serakki::space::ensure_inventory(world, world.items.ids[child_a], sp11_def, nullptr);
    const Slot grandchild = serakki::item::create(world, 0, nested_inv, 0, 0);
    ENGINE_CHECK(root_inv_b != kNoSlot && bystander_inv != kNoSlot && grandchild != kNoSlot);
    inspect(world);

    const Identity root_id = world.items.ids[root];
    const Identity bystander_id = world.items.ids[bystander];
    {
        Savepoint tx(world);
        const serakki::undo::Mark before = serakki::undo::mark(world.journal);
        const auto rep = serakki::retirement::retire(world, root, 10);
        // root + child_a + 2 initial items in root_inv_b + grandchild = 5 retired items
        ENGINE_CHECK(rep.items.size() == 5);
        ENGINE_CHECK(rep.items[0].id == root_id);
        ENGINE_CHECK(serakki::space::find(world.spaces, world.spaces.rows[bystander_inv].id) == bystander_inv);
        ENGINE_CHECK(serakki::space::address::find(world.spaces.by_address, {bystander_id, 11}) == bystander_inv);
        ENGINE_CHECK(serakki::space::address::find(world.spaces.by_address, {root_id, 11}) == kNoSlot);
        inspect(world);
        {
            Pin earlier_pin(world, before);
            ENGINE_CHECK(serakki::space::address::find(world.spaces.by_address, {root_id, 11}) == root_inv_a);
            ENGINE_CHECK(serakki::space::first_owned(world.spaces, world.items.ids[root]) == root_inv_a);
            ENGINE_CHECK(world.spaces.rows[root_inv_a].owner_next == root_inv_b);
            ENGINE_CHECK(world.spaces.rows[root_inv_b].owner_next == kNoSlot);
            inspect(world);
        }
        ENGINE_CHECK(serakki::space::address::find(world.spaces.by_address, {root_id, 11}) == kNoSlot);
        inspect(world);
    }
    ENGINE_CHECK(serakki::space::address::find(world.spaces.by_address, {root_id, 11}) == root_inv_a);
    ENGINE_CHECK(serakki::space::first_owned(world.spaces, world.items.ids[root]) == root_inv_a);
    ENGINE_CHECK(world.spaces.rows[root_inv_a].owner_next == root_inv_b);
    inspect(world);
}

void test_world_transactions(const Config &cfg) {
    test_world_undo_and_rewind_involution(cfg);
    test_world_savepoint_restores_dirty(cfg);
    test_world_swap_exhausted_revisions_preserves_board(cfg);
    test_world_reset_rollback_preserves_board_index(cfg);
    test_world_repeated_rewind_and_nested_rollback_bound_snapshots(cfg);
    test_world_multi_step_advance_rollback_restores_schedule(cfg);
    test_world_interval_credit_rollback();
    test_world_inventory_tree_retire_and_owner_index(cfg);
}
