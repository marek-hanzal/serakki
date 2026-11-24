#pragma once

#include "location/schema/location.hpp"

namespace serakki::grid {

    /**
     * Cell coordinates for an operation that already knows its grid. Layout masks,
     * routing and placement use this pair within that grid's bounds.
     */
    using Position = location::Location;

} // namespace serakki::grid
