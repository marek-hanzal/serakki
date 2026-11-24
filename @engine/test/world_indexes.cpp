// long-file: 510 lines; verifies Session indexes across rewind, rollback and slot reuse.
#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere/fn/find.hpp"
#include "atmosphere/fn/override.hpp"
#include "board-location/schema/location.hpp"
#include "board/fn/matches.hpp"
#include "board/fn/occupant.hpp"
#include "board/schema/rows.hpp"
#include "check.hpp"
#include "clock/fn/set.hpp"
#include "clock/schema/clock.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/fn/find.hpp"
#include "condition/fn/prepare.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "counter/fn/find.hpp"
#include "counter/fn/value.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "group/fn/find.hpp"
#include "group/schema/catalog.hpp"
#include "identity/schema/identity.hpp"
#include "interval/fn/schedule.hpp"
#include "item-handle/fn/capture.hpp"
#include "item-handle/fn/live.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/fn/move.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/find.hpp"
#include "job/fn/lifecycle.hpp"
#include "job/fn/schedule.hpp"
#include "job/schema/jobs.hpp"
#include "location/schema/location.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "outcome/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
#include "population/fn/board.hpp"
#include "population/fn/world.hpp"
#include "production-input/schema/scratch.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "random/schema/state.hpp"
#include "recipe/fn/find.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "record/fn/clear.hpp"
#include "record/schema/records.hpp"
#include "retirement/fn/retire.hpp"
#include "selector/fn/matches.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "session-state/fn/capture.hpp"
#include "session-state/fn/write.hpp"
#include "session-state/schema/state.hpp"
#include "session/fn/create.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "simulation/constant/step_ms.hpp"
#include "simulation/fn/advance.hpp"
#include "simulation/schema/scratch.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/writer.hpp"
#include "slot/schema/slot.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-reset/fn/replace.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/contains.hpp"
#include "space/fn/find.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "start/schema/definition.hpp"
#include "timing-wheel/constant/buckets.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"
#include "undo/fn/reconcile.hpp"
#include "undo/schema/pin.hpp"
#include "undo/schema/savepoint.hpp"

#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <variant>
#include <vector>

namespace wire = serakki::skb3;

using serakki::definition::kNoIndex;
using serakki::simulation::kStepMs;
using serakki::slot::kNoSlot;

using serakki::config::Config;
using serakki::counter::Value;
using serakki::query::Reach;
using serakki::selector::Selector;

using serakki::board::matches;
using serakki::board::occupant;

using serakki::identity::Identity;
using serakki::job::record::JobRecord;
using serakki::session::Session;
using serakki::slot::Slot;
using serakki::undo::Pin;
using serakki::undo::Savepoint;

static void check_board_indexes(const Session &world) {
    const auto &items = world.items;
    const auto &cfg = *world.config;
    const auto &groups = cfg.groups;
    /* The authored fixture places both Items in Group 81 and only Item 2 in Group 82. */
    const serakki::definition::Index first_item = serakki::item::find(cfg.items, 1);
    const serakki::definition::Index second_item = serakki::item::find(cfg.items, 2);
    const serakki::definition::Index shared_group = serakki::group::find(groups, 81);
    const serakki::definition::Index extra_group = serakki::group::find(groups, 82);
    ENGINE_CHECK(first_item != kNoIndex && second_item != kNoIndex && shared_group == 62 && extra_group == 63);
    std::vector<std::uint32_t> total_by_item(cfg.items.entries.size());
    std::vector<std::uint32_t> total_by_group(groups.uids.size());
    std::size_t indexed_items = 0;
    for (const auto &board : world.spaces.rows) {
        if (!board.alive) {
            continue;
        }
        const auto &def = cfg.spaces.entries[board.active_def];
        ENGINE_CHECK(board.width == def.width && board.height == def.height);
        const auto cell_count = static_cast<std::size_t>(def.width) * def.height;
        std::vector<Slot> cells(cell_count, kNoSlot);
        std::vector<serakki::definition::Index> cell_defs(cell_count, kNoIndex);
        std::vector<std::uint32_t> by_item(cfg.items.entries.size());
        std::vector<std::uint32_t> by_group(groups.uids.size());
        serakki::board::Rows rows{};
        std::uint32_t population = 0;

        for (std::size_t index = 0; index < items.ids.size(); ++index) {
            const Slot item = static_cast<Slot>(index);
            const Identity id = items.ids[item];
            if (id == 0) {
                continue;
            }
            const auto loc = items.locations[item];
            if (loc.space != board.id) {
                continue;
            }

            ENGINE_CHECK(serakki::item::find(items, id) == item && serakki::space::contains(def, loc.x, loc.y));
            const auto item_def = items.definitions[item];
            const auto cell = loc.y * def.width + loc.x;
            ENGINE_CHECK(cells[cell] == kNoSlot);
            cells[cell] = item;
            cell_defs[cell] = item_def;
            rows[loc.y] |= std::uint64_t{1} << loc.x;
            ++population;
            ++by_item[item_def];
            ++total_by_item[item_def];
            ENGINE_CHECK(item_def == first_item || item_def == second_item);
            ENGINE_CHECK(
                serakki::selector::matches(cfg.items.entries, item_def, serakki::selector::Kind::group, shared_group)
            );
            ENGINE_CHECK(
                serakki::selector::matches(cfg.items.entries, item_def, serakki::selector::Kind::group, extra_group) ==
                (item_def == second_item)
            );
            ++by_group[shared_group];
            ++total_by_group[shared_group];
            if (item_def == second_item) {
                ++by_group[extra_group];
                ++total_by_group[extra_group];
            }
        }

        ENGINE_CHECK(board.cells == cells && board.cell_defs == cell_defs);
        ENGINE_CHECK(board.occupied_rows == rows);
        ENGINE_CHECK(board.count_by_item == by_item && board.count_by_group == by_group);
        ENGINE_CHECK(board.item_count == population);
        ENGINE_CHECK(board.empty_count == def.enabled_cells.size() - population);
        indexed_items += population;
    }
    ENGINE_CHECK(indexed_items == items.live_count);
    for (serakki::definition::Index def = 0; def < total_by_item.size(); ++def) {
        const Selector sel{serakki::selector::Kind::item, {cfg.items.entries[def].uid, def}};
        ENGINE_CHECK(serakki::population::world(world.population, items.live_count, sel) == total_by_item[def]);
    }
    for (serakki::definition::Index group = 0; group < total_by_group.size(); ++group) {
        const Selector sel{serakki::selector::Kind::group, {groups.uids[group], group}};
        ENGINE_CHECK(serakki::population::world(world.population, items.live_count, sel) == total_by_group[group]);
    }
}

static void test_board_indexes_and_reused_slots(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    const auto &items = world.items;
    const auto &spaces = world.spaces;
    const Slot home = serakki::space::ensure_global(world, serakki::space::find(cfg.spaces, 10), nullptr);
    const serakki::definition::Index remote_def = serakki::space::find(cfg.spaces, 11);
    const Slot remote = serakki::space::ensure_global(world, remote_def, nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    const Slot mover = occupant(spaces.rows[home], 0, 0);
    const Slot retired = occupant(spaces.rows[home], 1, 0);
    ENGINE_CHECK(mover != kNoSlot && retired != kNoSlot);
    const Identity retired_id = items.ids[retired];
    const Identity mover_rev = items.revisions[mover];
    const serakki::definition::Index other_def = serakki::item::find(cfg.items, 2);
    const Slot other = serakki::item::create(world, other_def, remote, 63, 3);
    {
        const auto &remote_board = spaces.rows[remote];
        const Selector any{};
        const Selector item{serakki::selector::Kind::item, {2, other_def}};
        const Selector group{serakki::selector::Kind::group, {82, serakki::group::find(cfg.groups, 82)}};
        ENGINE_CHECK(occupant(remote_board, 63, 3) == other);
        ENGINE_CHECK(matches(remote_board, cfg, 63, 3, item));
        ENGINE_CHECK(matches(remote_board, cfg, 63, 3, group));
        ENGINE_CHECK(!matches(spaces.rows[home], cfg, 0, 0, item));
        ENGINE_CHECK(!matches(spaces.rows[home], cfg, 0, 0, group));
        ENGINE_CHECK(occupant(remote_board, 0, 0) == kNoSlot && !matches(remote_board, cfg, 0, 0, any));
        ENGINE_CHECK(occupant(remote_board, remote_board.width, 3) == kNoSlot);
        ENGINE_CHECK(!matches(remote_board, cfg, remote_board.width, 3, any));
        ENGINE_CHECK(occupant(remote_board, 63, remote_board.height) == kNoSlot);
        ENGINE_CHECK(!matches(remote_board, cfg, 63, remote_board.height, any));
    }
    const auto item_slots = items.ids.size();
    const auto space_slots = world.spaces.rows.size();
    /*
     * Compare the state bytes in the checkpoint. Identity issuance during
     * the draft survives rollback.
     */
    serakki::skb3::Writer original_state;
    serakki::session::state::skb3::write(original_state, world, false);
    serakki::item::handle::ItemHandle discarded{};
    Slot discarded_inventory = kNoSlot;

    const auto check_original = [&] {
        ENGINE_CHECK(occupant(spaces.rows[home], 0, 0) == mover && items.revisions[mover] == mover_rev);
        ENGINE_CHECK(occupant(spaces.rows[home], 1, 0) == retired && serakki::item::find(items, retired_id) == retired);
        ENGINE_CHECK(occupant(spaces.rows[remote], 63, 3) == other);
        ENGINE_CHECK(items.live_count == 3 && world.spaces.live_count == 2);
        serakki::skb3::Writer restored_state;
        serakki::session::state::skb3::write(restored_state, world, false);
        ENGINE_CHECK(std::ranges::equal(wire::writer::bytes(restored_state), wire::writer::bytes(original_state)));
        check_board_indexes(world);
    };

    for (unsigned attempt = 0; attempt < 32; ++attempt) {
        Identity discarded_id = 0;
        Identity discarded_space_id = 0;
        {
            Savepoint transaction(world);
            const auto before = serakki::undo::mark(world.journal);
            serakki::item::move(world, mover, remote, 62, 3, true);
            serakki::item::swap(world, mover, other);
            (void)
                serakki::retirement::retire(world, retired, cfg.spaces.entries[world.spaces.rows[home].active_def].uid);
            const Slot provisional = serakki::item::create(world, other_def, home, 1, 0);
            discarded = serakki::item::handle::capture(items, provisional);
            discarded_id = items.ids[provisional];
            discarded_inventory = serakki::space::ensure_inventory(world, discarded_id, remote_def, nullptr);
            discarded_space_id = world.spaces.rows[discarded_inventory].id;

            ENGINE_CHECK(occupant(spaces.rows[remote], 63, 3) == mover);
            ENGINE_CHECK(
                occupant(spaces.rows[home], 1, 0) == provisional && serakki::item::find(items, retired_id) == kNoSlot
            );
            check_board_indexes(world);
            {
                Pin pin(world, before);
                check_original();
            }
            ENGINE_CHECK(
                serakki::item::handle::live(items, discarded) &&
                serakki::space::find(world.spaces, discarded_space_id) == discarded_inventory
            );
            check_board_indexes(world);
        }

        check_original();
        ENGINE_CHECK(
            !serakki::item::handle::live(items, discarded) && serakki::item::find(items, discarded_id) == kNoSlot
        );
        ENGINE_CHECK(serakki::space::find(world.spaces, discarded_space_id) == kNoSlot);
        ENGINE_CHECK(items.ids.size() == item_slots + 1 && world.spaces.rows.size() == space_slots + 1);
    }

    Savepoint accepted(world);
    const Slot first = serakki::item::create(world, other_def, home, 2, 0);
    const Slot second = serakki::item::create(world, other_def, home, 3, 0);
    ENGINE_CHECK(first == discarded.slot && !serakki::item::handle::live(items, discarded) && first != second);
    const Slot first_inventory = serakki::space::ensure_inventory(world, items.ids[first], remote_def, nullptr);
    const Slot second_inventory = serakki::space::ensure_inventory(world, items.ids[second], remote_def, nullptr);
    ENGINE_CHECK(first_inventory == discarded_inventory && first_inventory != second_inventory);
    serakki::undo::commit(accepted);
    const auto first_handle = serakki::item::handle::capture(items, first);
    ENGINE_CHECK(serakki::item::handle::live(items, first_handle) && !serakki::item::handle::live(items, discarded));
    check_board_indexes(world);
}

static void test_population_at_pinned_mark(const Config &cfg) {
    auto runtime_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &runtime = *runtime_owner;
    Savepoint draft(runtime);
    const auto before_space = serakki::undo::mark(runtime.journal);
    const Slot remote = serakki::space::ensure_global(runtime, serakki::space::find(cfg.spaces, 11), nullptr);
    const serakki::definition::Index item_definition = serakki::item::find(cfg.items, 2);
    serakki::item::create(runtime, item_definition, remote, 0, 0);
    serakki::item::create(runtime, item_definition, remote, 1, 0);
    const auto after_spawn = serakki::undo::mark(runtime.journal);
    const Identity origin_space = runtime.spaces.rows[remote].id;
    const serakki::definition::Reference item{2, item_definition};

    const serakki::query::Query adjacent_items{{serakki::selector::Kind::item, item}, Reach::adjacent};
    ENGINE_CHECK(serakki::population::board(runtime.spaces.rows[remote], cfg, adjacent_items, {0, 1}, 1) == 1);
    ENGINE_CHECK(serakki::population::board(runtime.spaces.rows[remote], cfg, adjacent_items, {0, 1}, 2) == 2);

    auto condition_scratch = serakki::condition::prepare(cfg);
    const auto condition_idx = serakki::condition::find(cfg.conditions, item_definition, 401);
    ENGINE_CHECK(condition_idx != serakki::definition::kNoIndex);
    serakki::condition::Context context{
        .session = runtime,
        .population_mark = before_space,
        .context_mark = after_spawn,
        .self_mark = after_spawn,
        .origin = serakki::board::location::Location{{0, 1}, origin_space},
        .author = item,
    };
    /* The origin exists in context. Its pinned population is zero before Space creation. */
    ENGINE_CHECK(serakki::condition::evaluate(condition_idx, context, condition_scratch).active);
    ENGINE_CHECK(
        serakki::undo::mark(runtime.journal) == after_spawn &&
        serakki::space::find(runtime.spaces, origin_space) == remote
    );
    context.population_mark = after_spawn;
    ENGINE_CHECK(!serakki::condition::evaluate(condition_idx, context, condition_scratch).active);
}

static void test_override_checkpoint_order(const Config &cfg) {
    auto runtime_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &runtime = *runtime_owner;
    const serakki::definition::Index remote_def = serakki::space::find(cfg.spaces, 11);
    const Slot remote = serakki::space::ensure_global(runtime, remote_def, nullptr);
    const Slot home = serakki::space::ensure_global(runtime, serakki::space::find(cfg.spaces, 10), nullptr);
    const Identity home_id = runtime.spaces.rows[home].id;
    const Identity remote_id = runtime.spaces.rows[remote].id;
    serakki::space::navigation::set_current(runtime, home_id);

    constexpr serakki::uid::Uid atmosphere_uid = 30;
    const serakki::definition::Index atmosphere = serakki::atmosphere::find(cfg.atmospheres, atmosphere_uid);
    /* Install the higher ID first to distinguish checkpoint order from insertion order. */
    serakki::atmosphere::install(runtime, home, atmosphere, std::nullopt);
    serakki::atmosphere::install(runtime, remote, atmosphere, std::nullopt);

    const auto check_overrides = [&](std::span<const Identity> expected_ids) {
        const auto state = serakki::session::state::capture(runtime);
        ENGINE_CHECK(state.atmospheres && state.atmospheres->size() == expected_ids.size());
        serakki::skb3::Writer expected_overrides;
        wire::writer::varint(expected_overrides, expected_ids.size());
        for (std::size_t index = 0; index < expected_ids.size(); ++index) {
            ENGINE_CHECK((*state.atmospheres)[index].space_id == expected_ids[index]);
            wire::writer::varint(expected_overrides, expected_ids[index]);
            wire::writer::varint(expected_overrides, atmosphere_uid);
            wire::writer::boolean(expected_overrides, false);
        }
        serakki::skb3::Writer encoded;
        serakki::session::state::skb3::write(encoded, runtime, false);
        const auto expected_bytes = wire::writer::bytes(expected_overrides);
        ENGINE_CHECK(wire::writer::bytes(encoded).size() >= expected_bytes.size());
        ENGINE_CHECK(std::ranges::equal(wire::writer::bytes(encoded).last(expected_bytes.size()), expected_bytes));
    };

    const std::array order{remote_id, home_id};
    check_overrides(order);
    {
        Savepoint draft(runtime);
        serakki::record::Records records;
        serakki::space::reset::replace(runtime, remote, remote_def, records, 10);
        check_overrides(std::array{home_id});
    }
    check_overrides(order);
}

static void test_far_job_and_interval_after_rollback(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);
    const Slot home = serakki::space::ensure_global(world, serakki::space::find(cfg.spaces, 10), nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    const Slot owner = occupant(world.spaces.rows[home], 0, 0);
    ENGINE_CHECK(owner != kNoSlot);
    const Identity owner_id = world.items.ids[owner];
    const serakki::definition::Index owner_def = world.items.definitions[owner];
    const serakki::definition::Index recipe = serakki::recipe::find(cfg.recipes, owner_def, 301);
    ENGINE_CHECK(recipe != kNoIndex);
    const auto runtime_ms = cfg.recipes.entries[recipe].runtime_ms;
    const auto due_step = runtime_ms / kStepMs;
    ENGINE_CHECK(due_step > serakki::timing::wheel::kRingSize && runtime_ms % kStepMs == 0);
    const Slot job = serakki::job::create(world, owner, recipe);
    const auto job_id = world.jobs.rows[job].id;
    const serakki::definition::Index counter = serakki::counter::find(cfg.counters, 101);
    const auto start_time = world.header.time;
    const auto start_timer = serakki::interval::remaining(world.items, world.header, owner, 0);

    auto condition_scratch = serakki::condition::prepare(cfg);
    serakki::production::input::Scratch input_scratch;
    serakki::outcome::plan::Scratch plan_scratch;
    serakki::placement::Scratch placement;
    serakki::outcome::Scratch outcome_scratch{condition_scratch, plan_scratch, placement};
    serakki::simulation::Scratch simulation_scratch;

    const auto finish_job = [&] {
        serakki::record::Records records;
        serakki::random::State random{.words = {1, 2, 3, 4}};
        serakki::simulation::advance(world, records, random, 3, simulation_scratch, outcome_scratch, input_scratch);
        ENGINE_CHECK(serakki::counter::value(world.items, owner, counter) == Value{6});
        serakki::simulation::advance(
            world,
            records,
            random,
            due_step - 4,
            simulation_scratch,
            outcome_scratch,
            input_scratch
        );
        ENGINE_CHECK(
            serakki::job::find(world.jobs, job_id) == job &&
            serakki::job::remaining(world.jobs, world.header.job_timeline_ms, job) == kStepMs
        );
        ENGINE_CHECK(serakki::counter::value(world.items, owner, counter) == Value{20});
        serakki::simulation::advance(world, records, random, 1, simulation_scratch, outcome_scratch, input_scratch);
        ENGINE_CHECK(serakki::job::find(world.jobs, job_id) == kNoSlot && world.items.job_slots[owner] == kNoSlot);
        ENGINE_CHECK(serakki::counter::value(world.items, owner, counter) == Value{17});
    };

    {
        Savepoint rejected(world);
        finish_job();
    }
    ENGINE_CHECK(world.header.time == start_time && serakki::counter::value(world.items, owner, counter) == Value{5});
    ENGINE_CHECK(serakki::job::find(world.jobs, job_id) == job && world.items.job_slots[owner] == job);
    ENGINE_CHECK(world.jobs.rows[job].recipe_idx == recipe);
    ENGINE_CHECK(
        serakki::job::remaining(world.jobs, world.header.job_timeline_ms, job) == runtime_ms &&
        serakki::interval::remaining(world.items, world.header, owner, 0) == start_timer
    );

    Savepoint retry(world);
    finish_job();
    serakki::undo::commit(retry);
    const Slot retiring_job = serakki::job::create(world, owner, recipe);
    const Identity retiring_job_id = world.jobs.rows[retiring_job].id;
    (void)serakki::retirement::retire(world, owner, cfg.start.current_space.uid);
    ENGINE_CHECK(serakki::job::find(world.jobs, retiring_job_id) == kNoSlot);
    const Slot replacement = serakki::item::create(world, owner_def, home, 0, 0);
    const Identity replacement_id = world.items.ids[replacement];
    ENGINE_CHECK(replacement == owner && replacement_id != owner_id && world.items.job_slots[replacement] == kNoSlot);
    Savepoint reuse(world);
    const auto before_job = serakki::undo::mark(world.journal);
    const Slot new_job = serakki::job::create(world, replacement, recipe);
    const Identity new_job_id = world.jobs.rows[new_job].id;
    ENGINE_CHECK(new_job == job && new_job_id != job_id && serakki::job::find(world.jobs, job_id) == kNoSlot);
    {
        Pin pin(world, before_job);
        ENGINE_CHECK(world.jobs.head == kNoSlot && serakki::job::find(world.jobs, new_job_id) == kNoSlot);
        ENGINE_CHECK(world.items.job_slots[replacement] == kNoSlot && serakki::undo::deferred(world) == 0);
    }
    ENGINE_CHECK(world.jobs.head == new_job && serakki::job::find(world.jobs, new_job_id) == new_job);
    ENGINE_CHECK(world.items.job_slots[replacement] == new_job);
    ENGINE_CHECK(serakki::job::remaining(world.jobs, world.header.job_timeline_ms, new_job) == runtime_ms);

    serakki::record::Records records;
    serakki::random::State random{.words = {1, 2, 3, 4}};
    serakki::simulation::advance(
        world,
        records,
        random,
        due_step - 1,
        simulation_scratch,
        outcome_scratch,
        input_scratch
    );
    ENGINE_CHECK(serakki::job::remaining(world.jobs, world.header.job_timeline_ms, new_job) == kStepMs);
    serakki::record::clear(records);
    serakki::simulation::advance(world, records, random, 1, simulation_scratch, outcome_scratch, input_scratch);
    ENGINE_CHECK(records.entries.size() > 0);
    const auto *completion = std::get_if<JobRecord>(&records.entries[0]);
    ENGINE_CHECK(completion && completion->kind == JobRecord::Kind::completed && completion->job == new_job_id);
    ENGINE_CHECK(completion->owner == replacement_id);
    ENGINE_CHECK(
        serakki::job::find(world.jobs, new_job_id) == kNoSlot && world.items.job_slots[replacement] == kNoSlot
    );
    serakki::undo::commit(reuse);
}

void test_world_indexes(const Config &cfg) {
    test_board_indexes_and_reused_slots(cfg);
    test_population_at_pinned_mark(cfg);
    test_override_checkpoint_order(cfg);
    test_far_job_and_interval_after_rollback(cfg);
}
