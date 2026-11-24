#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::reference {

    /*
     * Names one Item for a command. Exact references require the live
     * revision. Board references bind its definition and cell instead,
     * so unrelated revisions do not prevent an otherwise valid UI action.
     */
    struct Reference {
        serakki::identity::Identity item = 0;
        serakki::identity::Identity revision = 0;
        serakki::uid::Uid definition = 0;
        serakki::board::location::Location location{};
        bool exact = false;
    };

} // namespace serakki::item::reference
