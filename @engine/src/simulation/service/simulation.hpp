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
