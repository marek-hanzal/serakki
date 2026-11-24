#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::item::hold {

    /*
     * Identifies one temporary hold on a live Item. The pair lets a late
     * release distinguish this hold from a later one on the same Item.
     */
    struct Hold {
        /*
         * Session identity of the Item whose actions the hold constrains.
         */
        serakki::identity::Identity item_id = 0;

        /*
         * Token issued for this acquisition and required to release it.
         */
        serakki::identity::Identity hold_id = 0;
    };

} // namespace serakki::item::hold
