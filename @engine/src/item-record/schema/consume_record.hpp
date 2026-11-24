#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::record {

    /*
     * An Item spent as a material input to start Production. The record lets
     * presentation connect the consumed Item to its consumer after payment
     * has retired the material from World.
     */
    struct ConsumeRecord {
        /* Space where the material was before payment. */
        serakki::identity::Identity space = 0;

        /* Session identities of the consumed material and the Item paying for Production. */
        serakki::identity::Identity source = 0;
        serakki::identity::Identity consumer = 0;

        /* Definition UID and last Board cell of the consumed material. */
        serakki::uid::Uid item_uid = 0;
        serakki::board::location::Location location{};
    };

} // namespace serakki::item::record
