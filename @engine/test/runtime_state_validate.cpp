#include "clock/fn/set.hpp"
#include "space-navigation/fn/history.hpp"
#include "space/fn/lifecycle.hpp"
#include "check.hpp"
#include "space/fn/find.hpp"
#include "board/fn/occupant.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "item/schema/items.hpp"
#include "space/schema/spaces.hpp"
#include "session-state/fn/capture.hpp"
#include "session-state/fn/validate.hpp"
#include "session-state/schema/state.hpp"
#include "session/fn/create.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "definition/schema/def_ref.hpp"
#include "start/schema/definition.hpp"
#include "random/schema/state.hpp"

#include <memory>
#include <algorithm>
#include <string>
#include <string_view>
#include <vector>

using namespace neon;
using serakki::error::Failure;
using serakki::error::WireErrorCode;

using serakki::config::Config;

using serakki::identity::Identity;
using serakki::item::state::ItemState;
using serakki::session::Session;
using serakki::slot::Slot;

/* A restored State must never place an Item inside an Inventory it transitively owns. */
void test_runtime_state_rejects_inventory_cycle(const Config &cfg) {
    auto world_owner = serakki::session::create(std::make_unique<const Config>(cfg), {{1, 2, 3, 4}});
    auto &world = *world_owner;
    serakki::clock::set(world, cfg.start.time);
    const Slot home = serakki::space::ensure_global(world, cfg.start.current_space.idx, nullptr);
    serakki::space::navigation::set_current(world, world.spaces.rows[home].id);
    const Slot owner = serakki::board::occupant(world.spaces.rows[home], 0, 0);
    NEON_CHECK(owner != kNoSlot);
    const Identity owner_id = world.items.ids[owner];
    const Slot inventory = serakki::space::ensure_inventory(world, owner_id, serakki::space::find(cfg.spaces, 11), nullptr);
    serakki::session::state::State state = serakki::session::state::capture(world);
    serakki::session::state::validate(state, cfg);

    const auto item = std::ranges::find(state.items, owner_id, &ItemState::id);
    NEON_CHECK(item != state.items.end());
    item->location.space = world.spaces.rows[inventory].id;
    try {
        serakki::session::state::validate(state, cfg);
        NEON_CHECK(false);
    } catch (const Failure &failure) {
        NEON_CHECK(failure.code == WireErrorCode::invalid_runtime);
        NEON_CHECK(std::string_view(failure.message) == "Inventory ownership contains a cycle.");
    }
}
