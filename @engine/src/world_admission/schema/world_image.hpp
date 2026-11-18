#pragma once

#include "atmosphere/schema/atmosphere_receipt.hpp"
#include "game_clock/schema/clock.hpp"
#include "space/schema/space_receipt.hpp"
#include "work/schema/job.hpp"
#include "world/schema/item.hpp"

#include <optional>
#include <vector>

namespace serakki {
    // Cold owned ingress values. Import consumes this image; it is never retained
    // as a second mutable population beside canonical World columns.
    struct WorldImage {
        Clock time;
        bool entry_seen = false;
        bool cheats_ever_enabled = false;
        bool speed_up = false;
        Identity current = 0;
        Identity previous = 0;
        DefinitionId playlist = 0;
        std::vector<SpaceReceipt> spaces;
        std::vector<CapturedItem> items;
        std::vector<PaidJob> jobs;
        std::optional<std::vector<AtmosphereReceipt>> atmospheres;
    };
} // namespace serakki
