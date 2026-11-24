#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::undo {

    /*
     * Address, layout and list neighbors needed to reinstall a removed Space.
     * Items have their own entries and return to the reinstated Board separately.
     */
    struct SpaceSnapshot {
        serakki::slot::Slot slot = slot::kNoSlot;
        serakki::identity::Identity id = 0;
        serakki::identity::Identity owner_id = 0;
        serakki::uid::Uid creating_def = 0;
        definition::Index active_def = definition::kNoIndex;
        serakki::slot::Slot prev_space = slot::kNoSlot;
        serakki::slot::Slot next_space = slot::kNoSlot;
        serakki::slot::Slot owner_prev = slot::kNoSlot;
        serakki::slot::Slot owner_next = slot::kNoSlot;
        serakki::space::runtime::AtmosphereOverride atmosphere{};
        serakki::slot::Slot atmosphere_prev = slot::kNoSlot;
        serakki::slot::Slot atmosphere_next = slot::kNoSlot;
    };

} // namespace serakki::undo
