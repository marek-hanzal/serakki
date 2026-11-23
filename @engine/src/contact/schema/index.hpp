#pragma once

#include "contact/schema/match.hpp"

#include <vector>

namespace serakki::contact {

/*
 * Precomputed contact matches for one compiled Item catalog. Large
 * catalogs resolve pairs directly to avoid quadratic storage.
 */
struct Index {
    /* Row-major matches with source rows and target columns. Empty selects a rule scan. */
    std::vector<Match> matches;
};

}
