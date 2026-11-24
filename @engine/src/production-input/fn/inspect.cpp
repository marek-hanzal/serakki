#include "production-input/fn/inspect.hpp"

#include "production-input/fn/count.hpp"
#include "production-input/fn/match.hpp"
#include "production-input/schema/availability.hpp"
#include "production-input/schema/request.hpp"
#include "production-input/schema/scratch.hpp"
#include "recipe/schema/input.hpp"
#include "recipe/schema/recipe.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <vector>

namespace serakki::production::input {

    std::vector<Availability> inspect(
        const serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        const serakki::recipe::Recipe &recipe,
        Scratch &scratch
    ) {
        if (recipe.materials.size() == 1) {
            const auto &material = recipe.materials.front();
            const std::uint64_t available = count(session, owner_slot, material);
            return {{available, material.quantity - available, available == material.quantity}};
        }
        (void)match(session, owner_slot, recipe, scratch);
        std::vector<Availability> availability;
        availability.reserve(scratch.requests.size());
        for (const auto &request : scratch.requests) {
            availability.push_back(
                {request.assigned, request.quantity - request.assigned, request.assigned == request.quantity}
            );
        }
        return availability;
    }

} // namespace serakki::production::input
