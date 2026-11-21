#include "check.hpp"
#include "admission/admission.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <array>
#include <cstddef>
#include <optional>
#include <utility>
#include <vector>

using namespace neon;

static void test_world_undo_and_rewind_involution(const Config &cfg) {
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
    const auto orig_c0 = w.counter_state(it0, 0);
    NEON_CHECK(orig_c0 && orig_c0->value.units == 500);
    const CounterState transferred{CounterVal{900}, CounterBounds{200, 1200, orig_c0->bounds.mask}};

    {
        World::Savepoint sp(w);
        const std::size_t m0 = w.undo_mark();

        auto d = w.apply_counter_delta(it0, 0, CounterVal{250});
        NEON_CHECK(d && d->second.value.units == 750 && w.item_rev(it0) != orig_rev0);
        const Identity delta_rev = w.item_rev(it0);
        const std::size_t before_transfer = w.undo_mark();
        w.set_or_add_counter(it0, 101, 0, transferred);
        NEON_CHECK(w.counter_state(it0, 0) == transferred && w.item_rev(it0) == delta_rev);
        {
            World::RewindGuard g(w, before_transfer);
            NEON_CHECK(w.counter_state(it0, 0) == d->second && w.item_rev(it0) == delta_rev);
        }
        w.relocate_item(it0, sp10, 2, 2, true);
        NEON_CHECK(w.occupant_at(sp10, 2, 2) == it0 && w.occupant_at(sp10, 0, 0) == kNoSlot);
        const Identity before_swap = w.identity_cursor();
        w.swap_items(it0, it1);
        NEON_CHECK(w.occupant_at(sp10, 2, 2) == it1 && w.occupant_at(sp10, 1, 0) == it0);
        NEON_CHECK(w.item_rev(it0) == before_swap + 1 && w.item_rev(it1) == before_swap + 2);
        w.relocate_item(it1, sp11, 3, 3, true);
        NEON_CHECK(w.occupant_at(sp11, 3, 3) == it1 && w.item_space_slot(it1) == sp11);
        const Identity draft_rev1 = w.item_rev(it1);
        const Slot spawned = w.spawn_item(0, sp10, 3, 0);
        NEON_CHECK(w.item_count() == 3);

        {
            World::RewindGuard g(w, m0);
            NEON_CHECK(w.item_count() == 2);
            NEON_CHECK(w.item_rev(it0) == orig_rev0 && w.item_rev(it1) == orig_rev1);
            NEON_CHECK(w.counter_state(it0, 0) == orig_c0);
            NEON_CHECK(w.occupant_at(sp10, 0, 0) == it0 && w.occupant_at(sp10, 1, 0) == it1);
            inspect_world_invariants(w);
        }
        NEON_CHECK(w.item_count() == 3);
        NEON_CHECK(w.occupant_at(sp11, 3, 3) == it1 && w.occupant_at(sp10, 3, 0) == spawned);
        NEON_CHECK(w.item_rev(it0) == before_swap + 1 && w.item_rev(it1) == draft_rev1);
        NEON_CHECK(w.counter_state(it0, 0) == transferred);
        inspect_world_invariants(w);
    }
    NEON_CHECK(w.item_count() == 2);
    NEON_CHECK(w.item_rev(it0) == orig_rev0 && w.item_rev(it1) == orig_rev1);
    NEON_CHECK(w.counter_state(it0, 0) == orig_c0);
    NEON_CHECK(w.occupant_at(sp10, 0, 0) == it0 && w.occupant_at(sp10, 1, 0) == it1);
    inspect_world_invariants(w);
}

static void test_world_savepoint_restores_dirty(const Config &cfg) {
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

static void test_world_swap_exhausted_revisions_preserves_board(const Config &cfg) {
    World world(cfg);
    world.set_time(cfg.start().time);
    const DefRef home_def = cfg.start().current_space;
    const Slot home = world.ensure_global_space(home_def.idx, nullptr);
    world.set_current_space(world.space(home).id);
    world.clear_dirty();

    const Slot a = world.occupant_at(home, 0, 0);
    const Slot b = world.occupant_at(home, 1, 0);
    NEON_CHECK(a != kNoSlot && b != kNoSlot);
    const Identity rev_a = world.item_rev(a);
    const Identity rev_b = world.item_rev(b);
    world.set_identity_cursor(kMaxSafeInt - 1);

    bool draft_untouched;
    {
        World::Savepoint tx(world);
        const std::size_t before = world.undo_mark();
        try {
            world.swap_items(a, b);
            NEON_CHECK(false);
        } catch (const Failure &failure) {
            NEON_CHECK(failure.wire_code() == WireErrorCode::invalid_runtime);
        }
        draft_untouched = world.undo_mark() == before && !world.dirty();
    }
    NEON_CHECK(world.identity_cursor() == kMaxSafeInt);
    NEON_CHECK(world.item_rev(a) == rev_a && world.item_rev(b) == rev_b);
    NEON_CHECK(world.occupant_at(home, 0, 0) == a && world.occupant_at(home, 1, 0) == b);
    NEON_CHECK(draft_untouched);
    inspect_world_invariants(world);
}

static void test_world_rejected_reset_restores_board_index(const Config &cfg) {
    World world(cfg);
    world.set_time(cfg.start().time);
    const DefRef home_def = cfg.start().current_space;
    const DefIdx reset_def = cfg.find_space(11);
    const Slot home = world.ensure_global_space(home_def.idx, nullptr);
    world.set_current_space(world.space(home).id);
    world.clear_dirty();

    const Slot a = world.occupant_at(home, 0, 0);
    const Slot b = world.occupant_at(home, 1, 0);
    NEON_CHECK(a != kNoSlot && b != kNoSlot);
    const auto check_original_board = [&] {
        const auto &board = world.space(home);
        NEON_CHECK(board.board_indexed && board.active_def == home_def.idx);
        NEON_CHECK(board.width == 4 && board.height == 4 && board.empty_count == 14);
        NEON_CHECK(board.cells[0] == a && board.cells[1] == b);
        NEON_CHECK(board.cell_defs[0] == world.item_def(a) && board.cell_defs[1] == world.item_def(b));
        NEON_CHECK(board.occupied_rows[0] == 3 && board.occupied_rows[1] == 0);
        NEON_CHECK(!world.needs_admission());
        inspect_world_invariants(world);
    };
    const auto check_unindexed_draft = [&](Slot inserted) {
        const auto &board = world.space(home);
        NEON_CHECK(!board.board_indexed && board.active_def == reset_def);
        NEON_CHECK(board.width == 3 && board.height == 2 && board.empty_count == 5);
        NEON_CHECK(board.item_count == 2 && board.cells[4] == inserted);
        NEON_CHECK(board.cell_defs[4] == world.item_def(inserted));
        NEON_CHECK(board.occupied_rows[0] == 0 && board.occupied_rows[1] == 2);
        NEON_CHECK(world.needs_admission() && world.occupant_at(home, 1, 1) == inserted);
    };

    try {
        World::Savepoint tx(world);
        const std::size_t before = world.undo_mark();
        ReceiptArena receipts;
        world.reset_space(home, reset_def, receipts, home_def.uid);
        const Slot inserted = world.occupant_at(home, 1, 1);
        NEON_CHECK(inserted != kNoSlot);
        check_unindexed_draft(inserted);
        {
            World::RewindGuard rewind(world, before);
            check_original_board();
        }
        check_unindexed_draft(inserted);
        validate_live_world(world);
        NEON_CHECK(false);
    } catch (const Failure &failure) {
        NEON_CHECK(failure.wire_code() == WireErrorCode::runtime_invalid);
    }
    NEON_CHECK(!world.dirty());
    check_original_board();

    World::Savepoint next(world);
    const Slot added = world.spawn_item(world.item_def(a), home, 2, 0);
    NEON_CHECK(world.occupant_at(home, 2, 0) == added && world.space(home).empty_count == 13);
    next.commit();
    inspect_world_invariants(world);
}

void test_world_transactions(const Config &cfg, const Config &invalid_reset_cfg) {
    test_world_undo_and_rewind_involution(cfg);
    test_world_savepoint_restores_dirty(cfg);
    test_world_swap_exhausted_revisions_preserves_board(cfg);
    test_world_rejected_reset_restores_board_index(invalid_reset_cfg);
}
