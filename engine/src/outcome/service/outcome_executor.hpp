#pragma once

#include "outcome/schema/outcome_status.hpp"
#include "outcome/service/outcome_planner.hpp"
#include "receipt/service/receipt_arena.hpp"

#include <vector>

namespace serakki {
    class Production;
    class Movement;

    class OutcomeExecutor {
      public:
        OutcomeExecutor(const Catalog &catalog, OutcomePlanner &planner, Production &production,
                        Movement &movement);

        // Preparation draws are retained after an expected block. A mixed attempt
        // owns its World/receipt savepoint; a fully admitted Counter packet needs no
        // child undo scope and retains no preparation observation while applying.
        [[nodiscard]] OutcomeStatus attempt(World &world, ReceiptArena &receipts,
                                            CatalogSlot program, const OutcomeFrame &frame,
                                            Random &random);

        // Already prepared sibling interaction branches share their caller's atomic
        // scope. Each selected table owns its ordinary 128-step Move budget.
        [[nodiscard]] OutcomeStatus apply(World &world, ReceiptArena &receipts,
                                          const SelectedPlan &plan, Random &random);

      private:
        struct PlacementScratch {
            std::vector<GridPoint> board, free, selected;
        };

        struct DestinationPlacement {
            BoardLocation origin;
            std::optional<ResetRecord> initialized;
        };

        [[nodiscard]] OutcomeStatus counter(World &world, ReceiptArena &receipts,
                                            const SelectedCounter &change);
        [[nodiscard]] OutcomeStatus packet(World &world, ReceiptArena &receipts,
                                           const SelectedPlan &plan, CounterPacket packet);
        [[nodiscard]] std::expected<DestinationPlacement, OutcomeRefusal>
        destination(World &world, const std::optional<SelectedDestination> &destination,
                    const std::optional<ExplicitTarget> &target, BoardLocation origin,
                    Placement placement);
        [[nodiscard]] std::expected<std::span<const GridPoint>, OutcomeRefusal>
        positions(const WorldRead &read, BoardLocation origin, std::uint64_t quantity,
                  Placement placement, Identity except, Random &random);
        [[nodiscard]] OutcomeStatus spawn(World &world, ReceiptArena &receipts,
                                          const SelectedSpawn &spawn, BoardLocation origin,
                                          Identity origin_item, Random &random);
        [[nodiscard]] OutcomeStatus self_drop(World &world, ReceiptArena &receipts,
                                              const SelectedSelfDrop &drop, BoardLocation origin,
                                              Random &random);
        [[nodiscard]] OutcomeStatus navigation(World &world, ReceiptArena &receipts,
                                               const SelectedNavigation &navigation);
        [[nodiscard]] OutcomeStatus order(World &world, ReceiptArena &receipts,
                                          const SelectedOrder &order, const SelectedPlan &plan);
        const Catalog &catalog_;
        OutcomePlanner &planner_;
        Production &production_;
        Movement &movement_;
        // Position selection and plain births never dispatch nested Outcomes. No
        // scratch reference crosses a reentrant Move/interaction call.
        PlacementScratch placement_;
    };
} // namespace serakki
