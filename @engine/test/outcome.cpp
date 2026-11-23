#include "board-location/schema/location.hpp"
#include "board/fn/occupant.hpp"
#include "check.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "condition/fn/prepare.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/def_ref.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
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
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "start/schema/definition.hpp"

#include <optional>
#include <vector>

using neon::DefRef;
using neon::kNoSlot;
using serakki::board::occupant;
using serakki::config::Config;
using serakki::runtime::Runtime;
using serakki::runtime::undo::Savepoint;
using serakki::slot::Slot;

void test_outcome_stops_when_inventory_origin_is_destroyed(const Config &cfg) {
    Runtime world(cfg);
    world.set_time(cfg.start.time);

    const DefRef home_def = cfg.start.current_space;
    const Slot home = world.ensure_global_space(home_def.idx, nullptr);
    const Slot owner = occupant(world.spaces().rows[home], 0, 0);
    NEON_CHECK(owner != kNoSlot);
    const serakki::identity::Identity owner_id = world.items().ids[owner];
    const Slot inventory = world.ensure_inventory_space(owner_id, serakki::space::find(cfg.spaces, 11), nullptr);
    const serakki::identity::Identity inventory_id = world.spaces().rows[inventory].id;
    world.set_current_space(world.spaces().rows[home].id);
    const Slot trigger = world.spawn_item(world.items().definitions[owner], inventory, 0, 0);

    auto condition_scratch = serakki::condition::prepare(cfg);
    serakki::production::input::Scratch input_scratch;
    serakki::outcome::plan::Scratch plan_scratch;
    serakki::placement::Scratch placement;
    serakki::outcome::Scratch outcome_scratch{condition_scratch, plan_scratch, placement};

    serakki::outcome::plan::Plan plan;
    plan.origin = world.items().locations[trigger];
    plan.effects.emplace_back(serakki::outcome::plan::Reset{home_def, 0, home_def});
    plan.effects.emplace_back(serakki::outcome::plan::Time{*serakki::clock::admit(21'600'000)});

    serakki::record::Records records;
    serakki::random::State random{.words = {1, 2, 3, 4}};
    Savepoint transaction(world);
    NEON_CHECK(serakki::outcome::apply(world, records, plan, random, outcome_scratch, input_scratch));
    transaction.commit();

    NEON_CHECK(serakki::space::find(world.spaces(), inventory_id) == kNoSlot);
    NEON_CHECK(serakki::item::find(world.items(), owner_id) == kNoSlot);
    NEON_CHECK(occupant(world.spaces().rows[home], 0, 0) != kNoSlot);
    NEON_CHECK(world.current_space() == world.spaces().rows[home].id);
    NEON_CHECK(world.time() == cfg.start.time);
}
