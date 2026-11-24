#pragma once

#include "definition/schema/index.hpp"

namespace serakki::recipe {

    struct Catalog;
    struct Recipe;

    /*
     * Appends a compiled Recipe whose UID has already been claimed by the
     * compiler. The returned index is the one stored by its owning Item.
     */
    [[nodiscard]] definition::Index insert(Catalog &catalog, Recipe &&recipe);

} // namespace serakki::recipe
