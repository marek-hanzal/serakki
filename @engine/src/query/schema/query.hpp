#pragma once

#include "query/schema/reach.hpp"
#include "selector/schema/selector.hpp"

namespace serakki::query {

    /*
     * Compiled criteria for finding or counting Items. The caller supplies the
     * live origin and interprets the result for its rule or material input.
     */
    struct Query {
        /* Which Item definitions qualify. */
        serakki::selector::Selector selector{};

        /* Where eligible Items can be found relative to the origin. */
        Reach reach = Reach::board;
    };

} // namespace serakki::query
