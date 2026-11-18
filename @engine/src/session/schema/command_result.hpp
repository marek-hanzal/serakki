#pragma once

#include "movement/schema/interaction.hpp"
#include "work/schema/job.hpp"
#include "world/schema/item.hpp"
#include <variant>

namespace serakki {
    struct AdvanceResult {
        std::uint64_t steps, simulated_ms;
    };

    struct CheatsResult {
        bool ever_enabled = false, speed_up = false;
    };

    struct TerminalResult {
        std::uint32_t capture = 0;
    };

    struct HoldResult {
        Identity item = 0, hold = 0;
    };

    struct RelocationResult {
        Identity item = 0;
        DefinitionId definition = 0;
        BoardLocation previous, location;
    };
    // Stable SKB2 result codes for ui.item.activate.
    enum class ActivationResult : std::uint8_t { open_detail = 1, accepted = 2, stale = 3 };
    // Live handles borrow only until this synchronous command's byte encoding ends.
    // Terminal results instead name owned command-arena captures.
    using CommandResult = std::variant<
        std::monostate,
        bool,
        CheatsResult,
        ItemHandle,
        TerminalResult,
        PaidJob,
        HoldResult,
        RelocationResult,
        DropResult,
        ReceiveResult,
        ActivationResult,
        AdvanceResult>;
} // namespace serakki
