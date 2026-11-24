#pragma once

#include "definition/schema/reference.hpp"
#include "query/schema/reach.hpp"

namespace serakki::outcome {

/* Selects the captured Self or which other producer to search for. */
struct OrderTarget {
    /* When true, the captured subject receives the Order directly. */
    bool is_self = false;

    /* Definition of a producer when the Order uses a query. */
    definition::Reference item{};

    /* Area considered when searching around the origin for a producer. */
    query::Reach reach = query::Reach::board;
};

}
