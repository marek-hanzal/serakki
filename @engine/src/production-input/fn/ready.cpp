#include "production-input/fn/ready.hpp"

#include "config/config_types.hpp"
#include "production-input/fn/count.hpp"
#include "production-input/fn/match.hpp"
#include "slot/schema/slot.hpp"

#include <optional>
#include <vector>

namespace serakki::production::input {

bool ready(
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    const neon::RecipeDef &recipe,
    Scratch &scratch
) {
    if (recipe.materials.empty()) return true;
    if (recipe.materials.size() == 1) {
        const auto &material = recipe.materials.front();
        return count(runtime, owner_slot, material) == material.quantity;
    }
    return !match(runtime, owner_slot, recipe, scratch).has_value();
}

}
