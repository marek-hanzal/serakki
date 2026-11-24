#pragma once

#include "contact/schema/match.hpp"
#include "contact/schema/row.hpp"

#include <vector>

namespace serakki::contact {

    /*
     * Contact lookup tables compiled from the same authored precedence.
     * A large catalog keeps selector rows so broad rules need no pair entries.
     */
    struct Index {
        /* Row-major matches for small catalogs, with source rows and target columns. */
        std::vector<Match> matches;

        /* Rows indexed by the source Item definition when no pair table is stored. */
        std::vector<Row> apply;

        /* Rows indexed by the target Item definition when no pair table is stored. */
        std::vector<Row> receive;
    };

} // namespace serakki::contact
