#pragma once

#include <cstdint>

namespace serakki::error {

    /* SKB3 tag of one diagnostic value attached to a failure. */
    enum class FailureField : std::uint8_t {
        item_id = 1,
        item_uid = 2,
        item_count = 3,
        entity_id = 4,
        owner_item_id = 5,
        production_uid = 6,
        input_index = 7,
        space = 8,
        space_uid = 9,
        atmosphere_uid = 10,
        phase_uid = 11,
        counter_uid = 12,
        group_uid = 13,
        definitions_uid = 14,
        condition_uid = 15,
        ruleset_uid = 16,
        rule_index = 17,
        reason = 18,
        job_ids = 19,
    };

} // namespace serakki::error
