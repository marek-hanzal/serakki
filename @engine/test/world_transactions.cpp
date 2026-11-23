// long-file: 445 lines; World transaction tests check that savepoints and rewind preserve canonical state, scheduling and ownership indexes.
#include "check.hpp"
#include "space/fn/find.hpp"
#include "item/fn/find.hpp"
#include "board/fn/occupant.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "slot/schema/slot_count.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "runtime-undo/service/rewind_guard.hpp"
#include "runtime-undo/schema/marks.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "condition/fn/prepare.hpp"
#include "config/schema/config.hpp"
#include "counter/fn/value.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/failure.hpp"
#include "clock/schema/clock.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "random/schema/state.hpp"
#include "kernel/types.hpp"
#include "outcome/schema/scratch.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
#include "production-input/schema/scratch.hpp"
#include "simulation/fn/advance.hpp"
#include "simulation/schema/scratch.hpp"
#include "runtime-index/fn/validate.hpp"
#include "runtime-state/fn/capture.hpp"
#include "runtime-state/fn/validate.hpp"
#include "runtime-state/schema/state.hpp"
#include "record/fn/clear.hpp"
#include "record/schema/records.hpp"
#include "runtime/service/runtime.hpp"
#include "item-state/schema/item_state.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-retirement/schema/report.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space/schema/spaces.hpp"
#include "item/schema/items.hpp"
#include "definition/schema/def_ref.hpp"
#include "start/schema/definition.hpp"

#include <array>
#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

using namespace neon;

using serakki::config::Config;

using serakki::board::occupant;
using serakki::clock::Clock;
using serakki::counter::Bounds;
using serakki::counter::Value;

using serakki::runtime::Runtime;
using serakki::runtime::undo::RewindGuard;
using serakki::runtime::undo::Savepoint;
using serakki::identity::Identity;
using serakki::slot::Slot;
using serakki::random::State;

void test_world_interval_credit_rollback();

static void inspect(const Runtime &world) {
    serakki::runtime::state::validate(serakki::runtime::state::capture(world), world.config());
    serakki::runtime::index::validate(world);
}

static void test_world_undo_and_rewind_involution(const Config &cfg) {
    Runtime w(cfg);
    w.set_time(cfg.start.time);
    const Slot sp10 = w.ensure_global_space(serakki::space::find(cfg.spaces, 10), nullptr);
    const Slot sp11 = w.ensure_global_space(serakki::space::find(cfg.spaces, 11), nullptr);
    w.set_current_space(w.spaces().rows[sp10].id);
    inspect(w);

    const Slot it0 = occupant(w.spaces().rows[sp10], 0, 0);
    const Slot it1 = occupant(w.spaces().rows[sp10], 1, 0);
    NEON_CHECK(it0 != kNoSlot && it1 != kNoSlot);
    const Identity orig_rev0 = w.items().revisions[it0];
    const Identity orig_rev1 = w.items().revisions[it1];
    const auto orig_c0 = w.counter_state(it0, 0);
    NEON_CHECK(orig_c0 && orig_c0->value.units == 5);
    const serakki::counter::state::CounterState transferred{
        Value{9}, Bounds{2, 12, orig_c0->bounds.mask}
    };

    {
        Savepoint sp(w);
        const serakki::runtime::undo::Mark m0 = w.undo_mark();

        auto d = w.apply_counter_delta(it0, 0, Value{2});
        NEON_CHECK(d && d->second.value.units == 7 && w.items().revisions[it0] != orig_rev0);
        const Identity delta_rev = w.items().revisions[it0];
        const serakki::runtime::undo::Mark before_transfer = w.undo_mark();
        w.set_or_add_counter(it0, 101, 0, transferred);
        NEON_CHECK(w.counter_state(it0, 0) == transferred && w.items().revisions[it0] == delta_rev);
        {
            RewindGuard g(w, before_transfer);
            NEON_CHECK(w.counter_state(it0, 0) == d->second && w.items().revisions[it0] == delta_rev);
        }
        w.relocate_item(it0, sp10, 2, 2, true);
        NEON_CHECK(occupant(w.spaces().rows[sp10], 2, 2) == it0 && occupant(w.spaces().rows[sp10], 0, 0) == kNoSlot);
        const Identity before_swap = w.identity_cursor();
        w.swap_items(it0, it1);
        NEON_CHECK(occupant(w.spaces().rows[sp10], 2, 2) == it1 && occupant(w.spaces().rows[sp10], 1, 0) == it0);
        NEON_CHECK(w.items().revisions[it0] == before_swap + 1 && w.items().revisions[it1] == before_swap + 2);
        w.relocate_item(it1, sp11, 3, 3, true);
        NEON_CHECK(occupant(w.spaces().rows[sp11], 3, 3) == it1 && w.items().space_slots[it1] == sp11);
        const Identity draft_rev1 = w.items().revisions[it1];
        const Slot spawned = w.spawn_item(0, sp10, 3, 0);
        NEON_CHECK(w.items().live_count == 3);

        {
            RewindGuard g(w, m0);
            NEON_CHECK(w.items().live_count == 2);
            NEON_CHECK(w.items().revisions[it0] == orig_rev0 && w.items().revisions[it1] == orig_rev1);
            NEON_CHECK(w.counter_state(it0, 0) == orig_c0);
            NEON_CHECK(occupant(w.spaces().rows[sp10], 0, 0) == it0 && occupant(w.spaces().rows[sp10], 1, 0) == it1);
            inspect(w);
        }
        NEON_CHECK(w.items().live_count == 3);
        NEON_CHECK(occupant(w.spaces().rows[sp11], 3, 3) == it1 && occupant(w.spaces().rows[sp10], 3, 0) == spawned);
        NEON_CHECK(w.items().revisions[it0] == before_swap + 1 && w.items().revisions[it1] == draft_rev1);
        NEON_CHECK(w.counter_state(it0, 0) == transferred);
        inspect(w);
    }
    NEON_CHECK(w.items().live_count == 2);
    NEON_CHECK(w.items().revisions[it0] == orig_rev0 && w.items().revisions[it1] == orig_rev1);
    NEON_CHECK(w.counter_state(it0, 0) == orig_c0);
    NEON_CHECK(occupant(w.spaces().rows[sp10], 0, 0) == it0 && occupant(w.spaces().rows[sp10], 1, 0) == it1);
    inspect(w);
}

static void test_world_savepoint_restores_dirty(const Config &cfg) {
    Runtime world(cfg);
    Savepoint outer(world);
    {
        Savepoint inner(world);
        world.set_time(Clock{1});
        NEON_CHECK(world.dirty());
    }
    NEON_CHECK(world.time() == Clock{});
    NEON_CHECK(!world.dirty());

    world.set_time(Clock{1});
    {
        Savepoint inner(world);
        world.set_time(Clock{2});
    }
    NEON_CHECK(world.time() == Clock{1});
    NEON_CHECK(world.dirty());
    outer.commit();
    NEON_CHECK(world.dirty());
}

static void test_world_swap_exhausted_revisions_preserves_board(const Config &cfg) {
    Runtime world(cfg);
    world.set_time(cfg.start.time);
    const DefRef home_def = cfg.start.current_space;
    const Slot home = world.ensure_global_space(home_def.idx, nullptr);
    world.set_current_space(world.spaces().rows[home].id);
    world.clear_dirty();

    const Slot a = occupant(world.spaces().rows[home], 0, 0);
    const Slot b = occupant(world.spaces().rows[home], 1, 0);
    NEON_CHECK(a != kNoSlot && b != kNoSlot);
    const Identity rev_a = world.items().revisions[a];
    const Identity rev_b = world.items().revisions[b];
    world.set_identity_cursor(kMaxSafeInt - 1);

    bool draft_untouched;
    {
        Savepoint tx(world);
        const serakki::runtime::undo::Mark before = world.undo_mark();
        try {
            world.swap_items(a, b);
            NEON_CHECK(false);
        } catch (const Failure &failure) {
            NEON_CHECK(failure.wire_code() == WireErrorCode::invalid_runtime);
        }
        draft_untouched = world.undo_mark() == before && !world.dirty();
    }
    NEON_CHECK(world.identity_cursor() == kMaxSafeInt);
    NEON_CHECK(world.items().revisions[a] == rev_a && world.items().revisions[b] == rev_b);
    NEON_CHECK(occupant(world.spaces().rows[home], 0, 0) == a && occupant(world.spaces().rows[home], 1, 0) == b);
    NEON_CHECK(draft_untouched);
    inspect(world);
}

static void test_world_reset_rollback_preserves_board_index(const Config &cfg) {
    Runtime world(cfg);
    world.set_time(cfg.start.time);
    const DefRef home_def = cfg.start.current_space;
    const DefIdx remote_def = serakki::space::find(cfg.spaces, 11);
    const Slot home = world.ensure_global_space(home_def.idx, nullptr);
    const Slot remote = world.ensure_global_space(remote_def, nullptr);
    world.set_current_space(world.spaces().rows[home].id);
    const DefIdx item_def = serakki::item::find(cfg.items, 1);
    const Slot original = world.spawn_item(item_def, remote, 63, 3);
    const Identity original_id = world.items().ids[original];
    world.clear_dirty();

    const auto check_original_board = [&] {
        NEON_CHECK(serakki::space::address::find(world.spaces().by_address, {0, 11}) == remote);
        const auto &board = world.spaces().rows[remote];
        NEON_CHECK(board.active_def == remote_def && board.width == 64 && board.height == 4);
        NEON_CHECK(board.item_count == 1 && board.empty_count == 254);
        NEON_CHECK(
            serakki::item::find(world.items(), original_id) == original &&
            occupant(world.spaces().rows[remote], 63, 3) == original
        );
        NEON_CHECK(board.cell_defs.back() == item_def && board.occupied_rows[3] == (std::uint64_t{1} << 63));
        inspect(world);
    };

    Identity reset_cursor = 0;
    {
        Savepoint tx(world);
        const serakki::runtime::undo::Mark before = world.undo_mark();
        serakki::record::Records records;
        world.reset_space(remote, home_def.idx, records, home_def.uid);
        const Slot first = occupant(world.spaces().rows[remote], 0, 0);
        const Slot second = occupant(world.spaces().rows[remote], 1, 0);
        NEON_CHECK(first != kNoSlot && second != kNoSlot && first != second);
        const auto check_reset_board = [&] {
            NEON_CHECK(
                serakki::space::address::find(world.spaces().by_address, {0, 11}) == remote &&
                serakki::space::address::find(world.spaces().by_address, {0, home_def.uid}) == home
            );
            const auto &board = world.spaces().rows[remote];
            NEON_CHECK(board.active_def == home_def.idx && board.width == 4 && board.height == 4);
            NEON_CHECK(board.item_count == 2 && board.empty_count == 14);
            NEON_CHECK(board.cells[0] == first && board.cells[1] == second);
            NEON_CHECK(board.cell_defs[0] == item_def && board.cell_defs[1] == item_def);
            NEON_CHECK(board.occupied_rows[0] == 3 && board.occupied_rows[3] == 0);
            NEON_CHECK(serakki::item::find(world.items(), original_id) == kNoSlot);
            inspect(world);
        };
        check_reset_board();
        {
            RewindGuard rewind(world, before);
            check_original_board();
        }
        check_reset_board();
        reset_cursor = world.identity_cursor();
    }
    NEON_CHECK(!world.dirty() && world.identity_cursor() == reset_cursor);
    check_original_board();

    Savepoint next(world);
    const Slot added = world.spawn_item(item_def, remote, 62, 3);
    NEON_CHECK(occupant(world.spaces().rows[remote], 62, 3) == added && world.spaces().rows[remote].empty_count == 253);
    NEON_CHECK(world.items().ids[added] > reset_cursor && world.items().revisions[added] > reset_cursor);
    next.commit();
    inspect(world);
}

static void test_world_repeated_rewind_and_nested_rollback_bound_snapshots(const Config &cfg) {
    Runtime world(cfg);
    world.set_time(cfg.start.time);
    const DefIdx sp10_def = serakki::space::find(cfg.spaces, 10);
    const DefIdx sp11_def = serakki::space::find(cfg.spaces, 11);
    const Slot home = world.ensure_global_space(sp10_def, nullptr);
    world.set_current_space(world.spaces().rows[home].id);
    const Slot existing = occupant(world.spaces().rows[home], 0, 0);
    NEON_CHECK(existing != kNoSlot);
    (void)world.ensure_inventory_space(world.items().ids[existing], sp11_def, nullptr);
    inspect(world);

    {
        Savepoint outer(world);
        const serakki::runtime::undo::Mark m0 = world.undo_mark();
        const Slot created = world.spawn_item(0, home, 2, 0);
        const Slot inv = world.ensure_inventory_space(world.items().ids[created], sp11_def, nullptr);
        const Slot child = world.spawn_item(0, inv, 0, 0);
        NEON_CHECK(child != kNoSlot);
        const serakki::runtime::undo::Mark mid = world.undo_mark();
        (void)world.retire_item_tree(existing, 10);

        const serakki::runtime::undo::Marks wm_before = world.undo_watermarks();
        const serakki::slot::SlotCount deferred_before = world.deferred_free_total();

        for (int i = 0; i < 64; ++i) {
            RewindGuard g1(world, mid);
            NEON_CHECK(serakki::item::find(world.items(), world.items().ids[created]) == created);
            {
                RewindGuard g2(world, m0);
                NEON_CHECK(world.items().live_count == 2);
                NEON_CHECK(world.spaces().live_count == 2);
            }
            NEON_CHECK(world.items().live_count == 4);
        }
        const serakki::runtime::undo::Marks wm_after = world.undo_watermarks();
        NEON_CHECK(wm_after.log == wm_before.log);
        NEON_CHECK(wm_after.headers == wm_before.headers);
        NEON_CHECK(wm_after.atmospheres == wm_before.atmospheres);
        NEON_CHECK(wm_after.items == wm_before.items);
        NEON_CHECK(wm_after.spaces == wm_before.spaces);
        NEON_CHECK(wm_after.jobs == wm_before.jobs);
        NEON_CHECK(wm_after.moves == wm_before.moves);
        NEON_CHECK(wm_after.counter_adds == wm_before.counter_adds);
        NEON_CHECK(world.deferred_free_total() == deferred_before);
        inspect(world);

        // Nested savepoint rollback must truncate all side snapshot buffers back to entry watermarks.
        {
            Savepoint inner(world);
            const Slot extra = world.spawn_item(0, home, 3, 0);
            (void)world.ensure_inventory_space(world.items().ids[extra], sp11_def, nullptr);
            world.set_time(Clock{3});
            world.install_atmosphere(home, 0, std::nullopt);
            (void)world.retire_item_tree(created, 10);
            NEON_CHECK(world.undo_watermarks().items > wm_before.items);
            NEON_CHECK(world.undo_watermarks().spaces > wm_before.spaces);
        }
        const serakki::runtime::undo::Marks wm_nested = world.undo_watermarks();
        NEON_CHECK(wm_nested.log == wm_before.log);
        NEON_CHECK(wm_nested.headers == wm_before.headers);
        NEON_CHECK(wm_nested.atmospheres == wm_before.atmospheres);
        NEON_CHECK(wm_nested.items == wm_before.items);
        NEON_CHECK(wm_nested.spaces == wm_before.spaces);
        NEON_CHECK(wm_nested.jobs == wm_before.jobs);
        NEON_CHECK(wm_nested.moves == wm_before.moves);
        NEON_CHECK(wm_nested.counter_adds == wm_before.counter_adds);
        inspect(world);
    }
    NEON_CHECK(world.items().live_count == 2);
    NEON_CHECK(world.spaces().live_count == 2);
    inspect(world);
}

static void test_world_multi_step_advance_rollback_restores_schedule(const Config &cfg) {
    Runtime world(cfg);
    world.set_time(cfg.start.time);
    const Slot home = world.ensure_global_space(serakki::space::find(cfg.spaces, 10), nullptr);
    world.set_current_space(world.spaces().rows[home].id);
    const Slot it0 = occupant(world.spaces().rows[home], 0, 0);
    const Slot it1 = occupant(world.spaces().rows[home], 1, 0);
    NEON_CHECK(it0 != kNoSlot && it1 != kNoSlot);
    const Clock start_time = world.time();
    const auto start_c0 = serakki::counter::value(world.items(), it0, 0);
    const std::uint64_t start_rem0 = world.item_timer_remaining(it0, 0);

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
        NEON_CHECK(world.time() != start_time);
        const auto c_mid = serakki::counter::value(world.items(), it0, 0);
        NEON_CHECK(c_mid && c_mid->units > start_c0->units);
        expected_after_15 = c_mid->units;
    }
    NEON_CHECK(world.time() == start_time);
    NEON_CHECK(serakki::counter::value(world.items(), it0, 0) == start_c0);
    NEON_CHECK(world.item_timer_remaining(it0, 0) == start_rem0);
    inspect(world);

    // Re-running the same 15 steps after rollback must fire timers identically.
    {
        Savepoint tx(world);
        State rng{.words = {1, 2, 3, 4}};
        serakki::record::clear(records);
        serakki::simulation::advance(world, records, rng, 15, simulation_scratch, outcome_scratch, input_scratch);
        const auto c_re = serakki::counter::value(world.items(), it0, 0);
        NEON_CHECK(c_re && c_re->units == expected_after_15);
        tx.commit();
    }
    inspect(world);
}

static void test_world_inventory_tree_retire_and_owner_index(const Config &cfg) {
    Runtime world(cfg);
    world.set_time(cfg.start.time);
    const DefIdx sp10_def = serakki::space::find(cfg.spaces, 10);
    const DefIdx sp11_def = serakki::space::find(cfg.spaces, 11);
    const Slot home = world.ensure_global_space(sp10_def, nullptr);
    world.set_current_space(world.spaces().rows[home].id);

    const Slot root = occupant(world.spaces().rows[home], 0, 0);
    const Slot bystander = occupant(world.spaces().rows[home], 1, 0);
    const Slot root_inv_a = world.ensure_inventory_space(world.items().ids[root], sp11_def, nullptr);
    const Slot root_inv_b = world.ensure_inventory_space(world.items().ids[root], sp10_def, nullptr);
    const Slot bystander_inv = world.ensure_inventory_space(world.items().ids[bystander], sp11_def, nullptr);
    const Slot child_a = world.spawn_item(0, root_inv_a, 0, 0);
    const Slot nested_inv = world.ensure_inventory_space(world.items().ids[child_a], sp11_def, nullptr);
    const Slot grandchild = world.spawn_item(0, nested_inv, 0, 0);
    NEON_CHECK(root_inv_b != kNoSlot && bystander_inv != kNoSlot && grandchild != kNoSlot);
    inspect(world);

    const Identity root_id = world.items().ids[root];
    const Identity bystander_id = world.items().ids[bystander];
    {
        Savepoint tx(world);
        const serakki::runtime::undo::Mark before = world.undo_mark();
        const auto rep = world.retire_item_tree(root, 10);
        // root + child_a + 2 initial items in root_inv_b + grandchild = 5 retired items
        NEON_CHECK(rep.items.size() == 5);
        NEON_CHECK(rep.items[0].id == root_id);
        NEON_CHECK(serakki::space::find(world.spaces(), world.spaces().rows[bystander_inv].id) == bystander_inv);
        NEON_CHECK(serakki::space::address::find(world.spaces().by_address, {bystander_id, 11}) == bystander_inv);
        NEON_CHECK(serakki::space::address::find(world.spaces().by_address, {root_id, 11}) == kNoSlot);
        inspect(world);
        {
            RewindGuard g(world, before);
            NEON_CHECK(serakki::space::address::find(world.spaces().by_address, {root_id, 11}) == root_inv_a);
            NEON_CHECK(serakki::space::first_owned(world.spaces(), world.items().ids[root]) == root_inv_a);
            NEON_CHECK(world.spaces().rows[root_inv_a].owner_next == root_inv_b);
            NEON_CHECK(world.spaces().rows[root_inv_b].owner_next == kNoSlot);
            inspect(world);
        }
        NEON_CHECK(serakki::space::address::find(world.spaces().by_address, {root_id, 11}) == kNoSlot);
        inspect(world);
    }
    NEON_CHECK(serakki::space::address::find(world.spaces().by_address, {root_id, 11}) == root_inv_a);
    NEON_CHECK(serakki::space::first_owned(world.spaces(), world.items().ids[root]) == root_inv_a);
    NEON_CHECK(world.spaces().rows[root_inv_a].owner_next == root_inv_b);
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
