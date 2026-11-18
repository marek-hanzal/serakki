#pragma once

#include "catalog/service/catalog.hpp"
#include "condition/service/conditions.hpp"
#include "game_random/service/random.hpp"
#include "outcome/schema/selected_plan.hpp"

#include <memory>
#include <vector>

namespace serakki {
    class OutcomePlanner {
      public:
        OutcomePlanner(const Catalog &catalog, Conditions &conditions);
        OutcomePlanner(const OutcomePlanner &) = delete;
        OutcomePlanner &operator=(const OutcomePlanner &) = delete;
        ~OutcomePlanner();
        [[nodiscard]] SelectedPlan prepare(CatalogSlot program, const OutcomeFrame &frame,
                                           Random &random);
        // Interaction has already admitted its explanatory header; Production output
        // has no table-header gate. Both enter the same body selection here.
        [[nodiscard]] SelectedPlan prepare_admitted(CatalogSlot program, const OutcomeFrame &frame,
                                                    Random &random);

      private:
        [[nodiscard]] SelectedPlan select(CatalogSlot program, const OutcomeFrame &frame,
                                          Random &random, bool header);
        void release(std::size_t depth) noexcept;
        const Catalog &catalog_;
        Conditions &conditions_;
        std::vector<std::unique_ptr<SelectionStorage>> depths_;
        std::size_t active_ = 0;
        friend class SelectedPlan;
    };
} // namespace serakki
