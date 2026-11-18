#include "world_memory/service/page_store.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory_resource>
#include <new>
#include <optional>
#include <stdexcept>
#include <vector>

namespace {
    using namespace serakki;

    void require(bool condition, const char *message) {
        if (!condition)
            throw std::runtime_error(message);
    }

    struct Row {
        std::uint32_t slot = std::numeric_limits<std::uint32_t>::max();
        std::int64_t value = 0;
    };

    class Upstream final : public std::pmr::memory_resource {
      public:
        bool reject = false;
        std::optional<std::size_t> allocations_left;
        std::size_t live_bytes = 0;

      private:
        void *do_allocate(std::size_t bytes, std::size_t alignment) override {
            if (reject || (allocations_left && *allocations_left == 0))
                throw std::bad_alloc{};
            if (allocations_left)
                --*allocations_left;
            auto *memory = std::pmr::new_delete_resource()->allocate(bytes, alignment);
            live_bytes += bytes;
            return memory;
        }

        void do_deallocate(void *memory, std::size_t bytes, std::size_t alignment) override {
            live_bytes -= bytes;
            std::pmr::new_delete_resource()->deallocate(memory, bytes, alignment);
        }

        bool do_is_equal(const std::pmr::memory_resource &other) const noexcept override {
            return this == &other;
        }
    };

    void lazy_defaults_and_column_movement() {
        PageStore store;
        std::vector<Column<Row>> columns;
        columns.emplace_back(store);
        columns.front().write(129) = {7, 19};
        for (std::size_t index = 0; index < 12; ++index)
            columns.emplace_back(store);
        const auto before = store.diagnostics();
        require(
            before.current_pages == 1 && columns.front().at(129).value == 19,
            "Column movement lost its stable current directory"
        );
        for (const auto &column : columns)
            require(
                column.at(1'000'000).slot == std::numeric_limits<std::uint32_t>::max(),
                "An absent lazy page lost the domain's nonzero default"
            );
        require(
            store.diagnostics().allocation_requests == before.allocation_requests &&
                store.diagnostics().current_pages == 1,
            "Reading untouched columns materialized pages or capacity"
        );
        {
            ReadFence fence(store);
            columns.front().write(0) = {8, 23};
            require(
                columns.front().at(0).value == 23 &&
                    columns.front().at(0, fence).slot ==
                        std::numeric_limits<std::uint32_t>::max() &&
                    columns.front().at(129, fence).value == 19,
                "A page born after a fence appeared in its earlier observation"
            );
        }
        require(
            store.diagnostics().live_pages == 2,
            "Closing a birth fence retained an unnecessary historical page"
        );
    }

    void nested_scope_ownership() {
        PageStore store;
        Column<std::uint64_t> values(store);
        Column<Row> newborn(store);
        values.write(0) = 10;
        {
            UndoScope outer(store);
            {
                UndoScope child(store);
                values.write(0) = 20;
                child.commit();
            }
            require(
                values.at(0) == 20 && values.before(0, outer) == 10,
                "A child-only write did not retain its ancestor's exact before-image"
            );
            {
                UndoScope child(store);
                values.write(0) = 30;
                newborn.write(512) = {9, 41};
            }
            require(
                values.at(0) == 20 && newborn.at(512).value == 0 &&
                    store.diagnostics().current_pages == 1,
                "Rejected nested work leaked values or a newly created page"
            );
            const auto allocations = store.diagnostics().allocation_requests;
            outer.rollback();
            require(
                values.at(0) == 10 && store.diagnostics().allocation_requests == allocations,
                "Outer rollback allocated or lost the original before-image"
            );
        }
        {
            ReadFence fence(store);
            {
                UndoScope rejected(store);
                values.write(0) = 70;
            }
            values.write(0) = 80;
            require(
                values.at(0, fence) == 10 && values.at(0) == 80,
                "A fence surviving rollback observed a later in-place mutation"
            );
        }
        require(
            store.diagnostics().current_pages == 1 && store.diagnostics().live_pages == 1,
            "Completed scopes retained an intermediate page version"
        );
    }

    void coherent_payload_and_indexes() {
        PageStore store;
        Column<std::uint64_t> identity(store), revision(store), hold(store);
        Column<std::uint32_t> generation(store), membership(store), grid(store), order(store);
        Column<Row> location(store);
        identity.write(3) = 100;
        revision.write(3) = 101;
        generation.write(3) = 4;
        membership.write(100) = 3;
        grid.write(9) = 3;
        order.write(0) = 3;
        location.write(3) = {2, 9};
        {
            ReadFence fence(store);
            {
                UndoScope scope(store);
                identity.write(3) = 200;
                revision.write(3) = 201;
                hold.write(3) = 202;
                generation.write(3) = 5;
                membership.write(100) = 99;
                grid.write(9) = 99;
                order.write(0) = 99;
                location.write(3) = {7, 11};
                scope.commit();
            }
            require(
                identity.at(3, fence) == 100 && revision.at(3, fence) == 101 &&
                    hold.at(3, fence) == 0 && generation.at(3, fence) == 4 &&
                    membership.at(100, fence) == 3 && grid.at(9, fence) == 3 &&
                    order.at(0, fence) == 3 && location.at(3, fence).slot == 2 &&
                    identity.at(3) == 200 && generation.at(3) == 5,
                "One observation mixed current payload, generation, order or grid membership"
            );
        }
        PageStore foreign;
        ReadFence foreign_fence(foreign);
        bool refused = false;
        try {
            static_cast<void>(identity.at(3, foreign_fence));
        } catch (const std::invalid_argument &) {
            refused = true;
        }
        require(refused, "A foreign World fence selected unrelated page metadata");
    }

    void overflow_lanes_and_generation_reuse() {
        PageStore store;
        Column<std::uint64_t> values(store);
        values.write(0) = 0;
        std::array<std::optional<ReadFence>, 12> fences;
        for (std::size_t index = 0; index < fences.size(); ++index) {
            fences[index].emplace(store);
            values.write(0) = index + 1;
        }
        for (std::size_t index = 0; index < fences.size(); ++index) {
            const auto &fence = fences[index];
            if (!fence)
                throw std::runtime_error("Expected a live overflow observation guard");
            require(
                values.at(0, *fence) == index,
                "An overflow guard lost its own directly indexed page version"
            );
        }
        for (auto index = fences.size(); index != 0; --index) {
            const auto allocations = store.diagnostics().allocation_requests;
            fences[index - 1].reset();
            require(
                store.diagnostics().allocation_requests == allocations,
                "Read-fence close allocated while releasing touched pages"
            );
        }
        const auto lanes = store.diagnostics().guard_lanes;
        {
            ReadFence reused(store);
            values.write(0) = 99;
            require(
                values.at(0, reused) == 12 && store.diagnostics().guard_lanes == lanes,
                "A recycled guard lane selected a stale generation or kept growing"
            );
        }
        require(
            store.diagnostics().live_pages == 1,
            "Closed overflow lanes retained their saved page ownership"
        );
    }

    void long_replay_has_no_version_history() {
        PageStore store;
        Column<std::uint64_t> values(store);
        values.write(0) = 0;
        {
            UndoScope command(store);
            std::uint64_t expected = 0;
            for (std::uint64_t step = 1; step <= 6000; ++step) {
                ReadFence observation(store);
                const auto previous = values.at(0);
                {
                    UndoScope attempt(store);
                    values.write(0) = step;
                    const auto allocations = store.diagnostics().allocation_requests;
                    if ((step & 1U) != 0) {
                        attempt.commit();
                        expected = step;
                    } else {
                        attempt.rollback();
                    }
                    require(
                        store.diagnostics().allocation_requests == allocations,
                        "Nested replay settlement allocated during commit/rollback"
                    );
                }
                require(
                    values.at(0, observation) == previous && values.at(0) == expected &&
                        values.before(0, command) == 0,
                    "Replay lost its outer before-image or operation-local observation"
                );
                require(
                    store.diagnostics().live_pages <= 3 &&
                        store.diagnostics().peak_live_pages <= 3 &&
                        store.diagnostics().page_keys == 1 && store.diagnostics().guard_lanes == 3,
                    "Replay retained per-step history instead of active ownership only"
                );
            }
            command.commit();
        }
        require(
            values.at(0) == 5999 && store.diagnostics().live_pages == 1 &&
                store.diagnostics().active_guards == 0,
            "Long replay settlement retained intermediate pages or guard slots"
        );
    }

    void live_capabilities_survive_page_and_lane_growth() {
        PageStore store;
        Column<Row> values(store);
        values.write(0) = {4, 10};
        std::array<std::optional<ReadFence>, 12> fences;
        for (auto &fence : fences)
            fence.emplace(store);
        std::vector<Column<Row>> late_columns;
        for (std::size_t index = 1; index <= 160; ++index) {
            values.write(index * 64) = {7, static_cast<std::int64_t>(index)};
            if (index % 10 == 0) {
                late_columns.emplace_back(store);
                late_columns.back().write(0) = {8, 90};
            }
        }
        values.write(0) = {5, 20};
        for (const auto &fence : fences) {
            if (!fence)
                throw std::runtime_error("Expected a live growing observation");
            require(
                values.at(0, *fence).value == 10 &&
                    values.at(std::size_t{160} * 64, *fence).slot ==
                        std::numeric_limits<std::uint32_t>::max() &&
                    late_columns.front().at(0, *fence).slot ==
                        std::numeric_limits<std::uint32_t>::max(),
                "Page-key, saved-table or moved-Column growth invalidated a live capability"
            );
        }
        for (auto index = fences.size(); index != 0; --index)
            fences[index - 1].reset();
        // Page births while all lanes are free must preserve a later warm open's
        // direct addressing contract, including the previously deepest lanes.
        for (std::size_t index = 161; index <= 320; ++index)
            values.write(index * 64) = {9, static_cast<std::int64_t>(index)};
        const auto allocations = store.diagnostics().allocation_requests;
        for (auto &fence : fences)
            fence.emplace(store);
        require(
            store.diagnostics().allocation_requests == allocations,
            "Reopening retained guard lanes allocated after later page births"
        );
        values.write(std::size_t{320} * 64) = {10, 900};
        for (const auto &fence : fences) {
            if (!fence)
                throw std::runtime_error("Expected a live reused observation");
            require(
                values.at(std::size_t{320} * 64, *fence).value == 320,
                "A free lane missed a later page birth or selected stale Saved ownership"
            );
        }
        for (auto index = fences.size(); index != 0; --index)
            fences[index - 1].reset();
        require(
            store.diagnostics().live_pages == store.diagnostics().current_pages,
            "Growing and reused guard tables retained closed historical pages"
        );
    }

    void failed_new_page_addressability_keeps_all_guard_owners_valid() {
        bool observed_failure = false;
        for (std::size_t budget = 0; budget < 4; ++budget) {
            Upstream upstream;
            {
                PageStore store(&upstream);
                Column<std::uint64_t, 1> values(store);
                for (std::size_t index = 0; index < 1024; ++index)
                    values.write(index) = index + 1;
                UndoScope outer(store);
                {
                    ReadFence fence(store);
                    {
                        UndoScope child(store);
                        upstream.allocations_left = budget;
                        bool failed = false;
                        try {
                            values.write(1024) = 99;
                        } catch (const std::bad_alloc &) {
                            failed = true;
                            observed_failure = true;
                        }
                        upstream.allocations_left.reset();
                        require(
                            (failed ? values.at(1024) == 0 : values.at(1024) == 99) &&
                                values.at(1024, fence) == 0 && values.before(1024, outer) == 0 &&
                                values.at(1023, fence) == 1024,
                            "Failed page-address preparation published partial values or guard "
                            "edges"
                        );
                        const auto allocations = store.diagnostics().allocation_requests;
                        child.rollback();
                        require(
                            values.at(1024) == 0 &&
                                store.diagnostics().allocation_requests == allocations,
                            "Partial page-address acquisition broke nonallocating child rollback"
                        );
                    }
                    values.write(1024) = 41;
                    require(
                        values.at(1024, fence) == 0 && values.before(1024, outer) == 0,
                        "Retry after addressability failure forgot a saved-null before-image"
                    );
                }
                const auto allocations = store.diagnostics().allocation_requests;
                outer.rollback();
                require(
                    values.at(1024) == 0 && values.at(1023) == 1024 &&
                        store.diagnostics().current_pages == 1024 &&
                        store.diagnostics().allocation_requests == allocations,
                    "Addressability failure prevented exact nonallocating ancestor rollback"
                );
                UndoScope reused(store);
                bool expired_refused = false;
                try {
                    static_cast<void>(values.before(1023, outer));
                } catch (const std::invalid_argument &) {
                    expired_refused = true;
                }
                require(
                    expired_refused,
                    "A closed scope became readable after its lane was reused by another guard"
                );
                reused.commit();
            }
            require(
                upstream.live_bytes == 0,
                "Failed or reused guard address tables retained upstream ownership"
            );
        }
        require(
            observed_failure,
            "The bounded allocation-failure scenario did not reach its fault"
        );
    }

    void failure_keeps_enclosing_rollback_available() {
        Upstream upstream;
        {
            PageStore store(&upstream);
            Column<std::uint64_t> values(store);
            Column<std::uint32_t, 1U << 20U> large(store);
            values.write(0) = 7;
            UndoScope scope(store);
            values.write(0) = 8;
            upstream.reject = true;
            bool failed = false;
            try {
                large.write(0) = 1;
            } catch (const std::bad_alloc &) {
                failed = true;
            }
            upstream.reject = false;
            require(
                failed && values.at(0) == 8 && large.at(0) == 0,
                "Failed page acquisition published a partial value"
            );
            const auto allocations = store.diagnostics().allocation_requests;
            scope.rollback();
            require(
                values.at(0) == 7 && large.at(0) == 0 && store.diagnostics().current_pages == 1 &&
                    store.diagnostics().allocation_requests == allocations,
                "Allocation failure prevented nonallocating enclosing rollback"
            );
        }
        require(upstream.live_bytes == 0, "Retired PageStore retained upstream allocations");
    }
} // namespace

void run_memory_tests() {
    lazy_defaults_and_column_movement();
    nested_scope_ownership();
    coherent_payload_and_indexes();
    overflow_lanes_and_generation_reuse();
    long_replay_has_no_version_history();
    live_capabilities_survive_page_and_lane_growth();
    failed_new_page_addressability_keeps_all_guard_owners_valid();
    failure_keeps_enclosing_rollback_available();
}
