#pragma once

#include "identity/schema/location.hpp"

#include <boost/describe.hpp>

namespace serakki::inline next {
    // A studio relocation: the Item and where it was and is.
    struct Relocation {
        Identity item_id = 0;
        Uid item_uid = 0;
        Location previous_location, location;
    };
    BOOST_DESCRIBE_STRUCT(Relocation, (), (item_id, item_uid, previous_location, location))
} // namespace serakki::inline next
