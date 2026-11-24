#pragma once

#include "condition/schema/result.hpp"
#include "detail-view/schema/work.hpp"
#include "production-input/schema/availability.hpp"
#include "uid/schema/uid.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::detail::view {

    /*
     * Carries one Recipe's controls, active work, material readiness and blocking
     * Condition for a single Detail read. Visibility and enabled state also
     * determine which lines the host receives and their order.
     */
    struct Line {
        serakki::uid::Uid recipe_uid = 0;
        std::uint64_t runtime_ms = 0;
        std::size_t input_count = 0;
        bool visible = false;
        bool enabled = false;
        bool controllable = false;
        bool paid = false;
        bool material_ready = false;
        bool play_ready = false;
        bool can_cancel = false;
        std::optional<Work> work;
        std::optional<std::vector<serakki::production::input::Availability>> readiness;
        std::optional<serakki::condition::Result> blocking_hint;
    };

} // namespace serakki::detail::view
