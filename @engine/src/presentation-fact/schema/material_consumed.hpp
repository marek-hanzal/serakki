#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::presentation::fact {

    /*
     * One payment from an observed material Item to the owner of a Job. The
     * previous Board supplies the actor that departed when payment committed.
     */
    struct MaterialConsumed {
        /* Identity of the consumed material Item. */
        serakki::identity::Identity source = 0;

        /* Identity of the Item whose Job consumed the material. */
        serakki::identity::Identity owner = 0;

        /* Definition UID used to match the material actor on the previous Board. */
        serakki::uid::Uid item_uid = 0;
    };

} // namespace serakki::presentation::fact
