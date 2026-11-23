#include "production-input/fn/inspect.hpp"

#include "config/config_types.hpp"
#include "production-input/fn/count.hpp"
#include "production-input/fn/match.hpp"
#include "production-input/schema/availability.hpp"
#include "production-input/schema/request.hpp"
#include "production-input/schema/scratch.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <vector>

namespace serakki::production::input {

std::vector<Availability> inspect(
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    const neon::RecipeDef &recipe,
    Scratch &scratch
) {
    if (recipe.materials.size() == 1) {
        const auto &material = recipe.materials.front();
        const std::uint64_t available = count(runtime, owner_slot, material);
        return {{available, material.quantity - available, available == material.quantity}};
    }
    (void)match(runtime, owner_slot, recipe, scratch);
    std::vector<Availability> availability;
    availability.reserve(scratch.requests.size());
    for (const auto &request : scratch.requests) {
        availability.push_back({request.assigned, request.quantity - request.assigned, request.assigned == request.quantity});
    }
    return availability;
}

}
