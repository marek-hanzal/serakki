#pragma once

#include "failure/schema/failure.hpp"
#include "view/schema/view.hpp"
#include "world/service/world_read.hpp"

#include <expected>

namespace serakki::inline next {
    // A Board as the player sees it: each member in Board order with its
    // material, Job progress and activation shortcut, and the Space's atmosphere.
    [[nodiscard]] std::expected<Board, Failure> project_board(const WorldRead &read, std::uint32_t space,
                                                              std::uint64_t epoch,
                                                              const Nullable<NavigationNotice> &notice);
} // namespace serakki::inline next
