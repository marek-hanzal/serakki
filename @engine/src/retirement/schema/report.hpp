#pragma once

#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/schema/order_key.hpp"
#include "retirement/schema/aborted_job.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::retirement {

    /*
     * Data needed to publish the removal of an Item and its Inventories.
     * The root comes first. The parallel order keys let a reset merge descendants
     * from several roots in their original World order. Evacuation is populated
     * when the removed Inventories contained the current Space.
     */
    struct Report {
        std::vector<serakki::item::state::ItemState> items;
        std::vector<serakki::item::OrderKey> item_orders;
        std::vector<AbortedJob> aborted_jobs;
        serakki::identity::Identity evacuated_from = 0;
        serakki::identity::Identity evacuated_to = 0;
        serakki::uid::Uid evacuated_def = 0;
    };

} // namespace serakki::retirement
