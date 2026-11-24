#include "recipe/fn/insert.hpp"

#include "definition/schema/index.hpp"
#include "flat-map/fn/edit.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"

#include <utility>
#include <vector>

namespace serakki::recipe {

    definition::Index insert(Catalog &catalog, Recipe &&recipe) {
        const auto index = static_cast<definition::Index>(catalog.entries.size());
        catalog.entries.push_back(std::move(recipe));
        try {
            flat_map::insert_or_assign(catalog.by_uid, catalog.entries.back().uid, index);
        } catch (...) {
            catalog.entries.pop_back();
            throw;
        }
        return index;
    }

} // namespace serakki::recipe
