#include "view/fn/item_view.hpp"

#include "failure/constant/failure_code.hpp"

namespace serakki::inline next {
    std::expected<ConditionResult, Failure> item_gate(const WorldRead &read, std::uint32_t item,
                                                      std::optional<Uid> condition, bool explain) {
        if (condition.value_or(0) == 0)
            return ConditionResult{true};
        return evaluate_condition(*condition, item_facts(read, item, explain));
    }

    Witness witness_of(const ConditionResult &result) {
        Witness witness{result.condition_uid, {}, result.witness.rule_index, result.has_hint};
        if (result.witness.group_uid != 0)
            witness.rule_set_uid = result.witness.group_uid;
        return witness;
    }

    std::expected<Uid, Failure> item_material(const WorldRead &read, std::uint32_t item) {
        const auto &artwork = read.config().items()[read.item_core(item).definition].source->artwork;
        if (artwork.alternatives)
            for (const auto &alternative : *artwork.alternatives) {
                const auto active = item_gate(read, item, alternative.condition_uid, false);
                if (!active)
                    return std::unexpected{active.error()};
                if (active->active)
                    return alternative.material_uid;
            }
        return artwork.material_uid;
    }

    std::expected<MaterialMatch, Failure> inspect_line(const WorldRead &read, std::uint32_t owner,
                                                       const config::ProductionLine &line) {
        if (std::ranges::any_of(line.input, [](const auto &input) { return input.quantity == 0; }))
            return std::unexpected{Failure{BareFailure{failure_code::invalid_runtime}}};
        return match_materials(read, owner, line.input);
    }
} // namespace serakki::inline next
