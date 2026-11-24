#include "board-location/schema/location.hpp"
#include "board/fn/occupant.hpp"
#include "check.hpp"
#include "clock/fn/admit.hpp"
#include "clock/fn/set.hpp"
#include "clock/schema/clock.hpp"
#include "condition/fn/prepare.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome-plan/schema/reset.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "outcome-plan/schema/time.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
#include "production-input/schema/scratch.hpp"
#include "random/schema/state.hpp"
#include "record/schema/records.hpp"
#include "session/fn/create.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/spaces.hpp"
#include "start/schema/definition.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/savepoint.hpp"

#include <memory>
#include <optional>
#include <vector>

using serakki::board::occupant;
using serakki::config::Config;
using serakki::session::Session;
using serakki::slot::kNoSlot;
using serakki::slot::Slot;
using serakki::undo::Savepoint;

void test_outcome_stops_when_inventory_origin_is_destroyed(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);

    const serakki::definition::Reference home_def = cfg.start.current_space;
    const Slot home = serakki::space::ensure_global(world, home_def.index, nullptr);
    const Slot owner = occupant(world.spaces.rows[home], 0, 0);
    ENGINE_CHECK(owner != kNoSlot);
    const serakki::identity::Identity owner_id = world.items.ids[owner];
    const Slot inventory =
        serakki::space::ensure_inventory(world, owner_id, serakki::space::find(cfg.spaces, 11), nullptr);
    const serakki::identity::Identity inventory_id = world.spaces.rows[inventory].id;
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    const Slot trigger = serakki::item::create(world, world.items.definitions[owner], inventory, 0, 0);

    auto condition_scratch = serakki::condition::prepare(cfg);
    serakki::production::input::Scratch input_scratch;
    serakki::outcome::plan::Scratch plan_scratch;
    serakki::placement::Scratch placement;
    serakki::outcome::Scratch outcome_scratch{condition_scratch, plan_scratch, placement};

    serakki::outcome::plan::Plan plan;
    plan.origin = world.items.locations[trigger];
    plan.effects.emplace_back(serakki::outcome::plan::Reset{home_def, 0, home_def});
    plan.effects.emplace_back(serakki::outcome::plan::Time{*serakki::clock::admit(21'600'000)});

    serakki::record::Records records;
    serakki::random::State random{.words = {1, 2, 3, 4}};
    Savepoint transaction(world);
    ENGINE_CHECK(serakki::outcome::apply(world, records, plan, random, outcome_scratch, input_scratch));
    serakki::undo::commit(transaction);

    ENGINE_CHECK(serakki::space::find(world.spaces, inventory_id) == kNoSlot);
    ENGINE_CHECK(serakki::item::find(world.items, owner_id) == kNoSlot);
    ENGINE_CHECK(occupant(world.spaces.rows[home], 0, 0) != kNoSlot);
    ENGINE_CHECK(world.header.current_space == world.spaces.rows[home].id);
    ENGINE_CHECK(world.header.time == cfg.start.time);
}
