#include "apply/fn/start_game.hpp"

#include "apply/fn/space.hpp"

namespace serakki::inline next {
    std::expected<std::monostate, Failure> start_game(ApplyContext &context) {
        auto &world = context.world;
        const auto read = world.read();
        if (read.places().current != 0 || read.item_count() != 0 || read.space_count() != 0) {
            FailureFields fields;
            fields.item_count = read.item_count();
            return std::unexpected{ReferencedFailure{failure_code::runtime_not_empty, std::move(fields)}};
        }
        const auto &config = world.config();
        for (const auto definition : config.startup().initial_spaces) {
            const auto uid = config.spaces()[definition].uid;
            const auto space = initialize_space(context, uid, 0);
            if (!space)
                return std::unexpected{space.error()};
            // Compilation proved the initial Spaces declared, and no owner can be held.
            SK_ASSERT(!space->refusal);
            context.receipts.append({SpaceReset{space->space, uid}, 0, true, false, true});
        }
        world.navigate(read.root_space(config.startup().current_space_uid));
        return {};
    }
} // namespace serakki::inline next
