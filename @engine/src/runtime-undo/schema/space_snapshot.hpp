#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::runtime::undo {

/*
 * Address, layout and list neighbors needed to reinstall a removed Space.
 * Items have their own entries and return to the reinstated Board separately.
 */
struct SpaceSnapshot {
    serakki::slot::Slot slot = neon::kNoSlot;
    serakki::identity::Identity id = 0;
    serakki::identity::Identity owner_id = 0;
    serakki::uid::Uid creating_def = 0;
    neon::DefIdx active_def = neon::kNoDef;
    serakki::slot::Slot prev_space = neon::kNoSlot;
    serakki::slot::Slot next_space = neon::kNoSlot;
    serakki::slot::Slot owner_prev = neon::kNoSlot;
    serakki::slot::Slot owner_next = neon::kNoSlot;
    serakki::space::runtime::AtmosphereOverride atmosphere{};
    serakki::slot::Slot atmosphere_prev = neon::kNoSlot;
    serakki::slot::Slot atmosphere_next = neon::kNoSlot;
};

}
