#pragma once

#include "world/service/world.hpp"

#include <cstdint>
#include <vector>

namespace serakki {
    class Conditions;
    class OutcomePlanner;
    class OutcomeExecutor;
    class ReceiptArena;
    class Random;

    // A sequential fixed-step owner. Scratch retains only selected handles and
    // authored ordinals; World owns all live clocks, eligibility and agenda locators.
    //
    // Every step advances the complete initialized World by exactly 100 ms: no room
    // rotation, parallel mutation or catch-up. Intervals use absolute deadlines on an
    // internal elapsed timeline independent of cyclic GameTime, and Time assignments
    // never advance scheduling, work or atmosphere progress. The ready cohort merges due
    // owners with deferred static-header faults in runtime identity order; a fault is
    // raised only at its owner's eligible turn. Birth fences exclude newly created timer
    // maps from same-step eligibility. Conditional Jobs evaluate Run in frozen
    // step-start Job order before credit and completion. Agendas keep membership and
    // locators in the same undo scope as their entries. A transition started on an
    // existing Space earns its step; a newly initialized Space does not.
    class Simulation {
      public:
        Simulation(
            const Catalog &catalog,
            Conditions &conditions,
            OutcomePlanner &planner,
            OutcomeExecutor &executor
        )
            : catalog_(catalog), conditions_(conditions), planner_(planner), executor_(executor) {
        }

        void advance(World &world, ReceiptArena &receipts, Random &random, std::uint64_t steps);

      private:
        void complete(World &world, ReceiptArena &receipts, Random &random, JobHandle job);
        void pulse(
            World &world,
            ReceiptArena &receipts,
            Random &random,
            ItemHandle owner,
            CatalogSlot interval
        );
        const Catalog &catalog_;
        Conditions &conditions_;
        OutcomePlanner &planner_;
        OutcomeExecutor &executor_;
        std::vector<JobHandle> runnable_;
        std::vector<JobHandle> due_jobs_;
        std::vector<JobHandle> ready_jobs_;
        std::vector<TimerTurn> timer_owners_;
        std::vector<CatalogSlot> due_intervals_;
    };
} // namespace serakki
