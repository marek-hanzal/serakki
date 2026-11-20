#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "failure/schema/failure.hpp"
#include "view/schema/view.hpp"
#include "world/service/world_read.hpp"

#include <expected>

namespace serakki::inline next {
    // What a Detail watch shows: a live Item by id, or the capture of the Item it
    // watched when that Item left the World with no successor in its cell.
    struct DetailSubject {
        Identity item = 0;
        const StateItem *removed = nullptr;
        std::uint64_t removed_at = 0;
    };

    // The Detail of one watch. A live Item evaluates every Line of a production or
    // action Item before its artwork; a removed one shows its captured counters,
    // its default artwork and every Line as visible and idle.
    [[nodiscard]] std::expected<Detail, Failure> project_detail(const WorldRead &read, std::uint64_t watch,
                                                                const DetailSubject &subject);
} // namespace serakki::inline next
