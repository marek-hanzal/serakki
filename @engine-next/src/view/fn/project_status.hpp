#pragma once

#include "failure/schema/failure.hpp"
#include "view/schema/view.hpp"
#include "world/service/world_read.hpp"

#include <expected>

namespace serakki::inline next {
    // Studio's production status of one live owner: its Job and every Line it
    // authors, whatever its UI and visibility, with what a tool start would meet.
    [[nodiscard]] std::expected<ProductionStatus, Failure> project_status(const WorldRead &read, Identity owner);
} // namespace serakki::inline next
