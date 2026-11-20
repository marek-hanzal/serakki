#include "apply/fn/effects.hpp"
#include "apply/fn/production.hpp"

namespace serakki::inline next {
    // A self Order reads Self and context as selected; a query Order reads its
    // candidates from the population alone.
    Applied apply_order(ApplyContext &context, const SelectedOrder &order, const OutcomeFrame &frame) {
        if (order.self && !order.candidates.empty() && context.world.read().item_row(order.candidates.front().item) == no_row)
            return done();
        const auto subject = order.self ? frame.self_world : frame.population;
        const auto setting = order.self ? frame.context : frame.population;
        for (const auto &candidate : order.candidates) {
            const auto live = context.world.read();
            const auto row = live.item_row(candidate.item);
            if (row == no_row || live.item_core(row).definition != candidate.definition)
                continue;
            const auto started = start_line(context, row, order.recipe,
                                            {frame.population, subject, setting, candidate.row, candidate.item,
                                             candidate.location, candidate.definition, false});
            if (!started)
                return std::unexpected{started.error()};
            if (!started->refusal)
                return done();
        }
        return refused(BareFailure{failure_code::order_unavailable});
    }
} // namespace serakki::inline next
