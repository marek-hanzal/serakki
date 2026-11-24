#include "production-input/fn/ready.hpp"

#include "production-input/fn/count.hpp"
#include "production-input/fn/match.hpp"
#include "recipe/schema/input.hpp"
#include "recipe/schema/recipe.hpp"
#include "slot/schema/slot.hpp"

#include <optional>
#include <vector>

namespace serakki::production::input {

    bool ready(
        const serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        const serakki::recipe::Recipe &recipe,
        Scratch &scratch
    ) {
        if (recipe.materials.empty()) {
            return true;
        }
        if (recipe.materials.size() == 1) {
            const auto &material = recipe.materials.front();
            return count(session, owner_slot, material) == material.quantity;
        }
        return !match(session, owner_slot, recipe, scratch).has_value();
    }

} // namespace serakki::production::input
