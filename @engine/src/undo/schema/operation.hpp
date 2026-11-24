#pragma once

#include <cstdint>

namespace serakki::undo {

    /* Selects the payload and the mutation an entry can reverse. */
    enum class Operation : std::uint8_t {
        header,
        timer_frontier,
        create_space,
        destroy_space,
        space_active_def,
        space_atmosphere,
        create_item,
        destroy_item,
        move_same_space,
        move_cross_space,
        item_swap,
        item_rev,
        item_hold,
        item_counter_set,
        item_counter_add,
        item_timer_set,
        create_job,
        destroy_job,
        job_clock,
    };

} // namespace serakki::undo
