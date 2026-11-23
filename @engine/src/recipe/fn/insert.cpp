#include "recipe/fn/insert.hpp"

#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"

#include <utility>
#include <vector>

namespace serakki::recipe {

neon::DefIdx insert(Catalog &catalog, Recipe &&recipe) {
    const auto index = static_cast<neon::DefIdx>(catalog.entries.size());
    catalog.entries.push_back(std::move(recipe));
    try {
        catalog.by_uid.insert_or_assign(catalog.entries.back().uid, index);
    } catch (...) {
        catalog.entries.pop_back();
        throw;
    }
    return index;
}

}
