#include "engine_profile/service/engine_profile.hpp"
#include "game_runtime/service/runtime_state.hpp"
#include "runtime_memory/service/paged_array.hpp"
#include "runtime_memory/service/receipt_store.hpp"

#include <array>
#include <cstdint>
#include <memory>
#include <stdexcept>

namespace {
void require(bool condition, const char *message) {
    if (!condition) {
        throw std::runtime_error(message);
    }
}

struct Item {
    std::uint32_t identity;
    std::int32_t counter;
};
} // namespace

void run_memory_tests() {
    serakki::CountingMemoryResource upstream;
    {
        auto memory = std::make_shared<serakki::RuntimeMemory>(&upstream);
        {
            serakki::PagedArray<Item, 8> world(memory);
            for (std::uint32_t index = 0; index < 100; ++index) {
                world.push_back({index, 1});
            }
            const auto original = world;
            {
                auto outer = world;
                outer.set(0, {0, 5});
                auto rejected = outer;
                rejected.set(0, {0, 99});
                rejected.push_back({100, 99});
                require(outer.at(0).counter == 5 && outer.size() == 100,
                        "Rejected nested writes escaped to their parent");
                world = outer;
                outer.set(0, {0, 6});
                require(world.at(0).counter == 5,
                        "Copy assignment shared subsequent mutable writes");
            }
            require(original.at(0).counter == 1 && world.at(0).counter == 5,
                    "Published write mutated a retained predecessor");
            world.push_back(world.at(0));
            require(world.at(100).counter == 5, "Aliased append lost its captured value");
            world.pop_back();

            // Rejected drafts repeatedly touch two pages while the original stays alive.
            // A leak or failure to recycle would keep increasing upstream allocations.
            const auto churn = [&world](std::uint32_t attempts) {
                for (std::uint32_t index = 0; index < attempts; ++index) {
                    auto rejected = world;
                    rejected.set(0, {0, static_cast<std::int32_t>(index)});
                    rejected.set(99, {99, static_cast<std::int32_t>(index)});
                    rejected.push_back({index, 0});
                    require(world.size() == 100 && world.at(0).counter == 5,
                            "Repeated rollback changed canonical values");
                }
            };
            churn(512);
            const auto warmed_allocations = memory->upstream().allocations;
            const auto warmed_bytes = memory->upstream().live_bytes;
            churn(10000);
            require(memory->upstream().allocations == warmed_allocations &&
                        memory->upstream().live_bytes == warmed_bytes,
                    "Warmed rollback workload continued allocating upstream memory");
        }
        require(memory->requests().live_bytes == 0, "Retired snapshots retain logical allocations");
    }
    require(upstream.counters().live_bytes == 0, "Retired session retains pooled heap memory");

    {
        auto memory = std::make_shared<serakki::RuntimeMemory>();
        serakki::ReceiptStore<std::uint32_t> receipts(memory);
        const std::array<std::uint32_t, 3> first_values{1, 2, 3};
        const std::array<std::uint32_t, 2> tail_values{4, 5};
        const std::array<std::uint32_t, 2> next_values{6, 7};
        const auto first = receipts.allocate(first_values);
        const auto tail = receipts.allocate(tail_values);
        const auto retained = receipts;
        receipts.release(first);
        const auto reused = receipts.allocate(next_values);
        require(reused.begin == first.begin && receipts.at(reused.begin) == 6 &&
                    retained.at(first.begin) == 1 && retained.live_size() == 5,
                "Receipt reuse corrupted a retained predecessor");
        receipts.release(reused);
        receipts.release(tail);
        require(receipts.size() == 0 && receipts.live_size() == 0,
                "Adjacent retired receipt ranges did not reclaim their tail");
        const auto churn = [&] {
            for (int repeat = 0; repeat < 2000; ++repeat) {
                const auto range = receipts.allocate(first_values);
                receipts.release(range);
            }
        };
        churn();
        const auto allocations = memory->upstream().allocations;
        churn();
        require(memory->upstream().allocations == allocations,
                "Warmed receipt creation/retirement kept growing its upstream pool");
    }

    // A snapshot explicitly retains its memory owner after its creating scope retires.
    auto surviving = [] {
        auto memory = std::make_shared<serakki::RuntimeMemory>();
        serakki::PagedArray<Item> result(memory);
        result.push_back({1, 7});
        return result;
    }();
    require(surviving.at(0).counter == 7, "Snapshot lost its retired session's memory owner");

    auto profile_memory = std::make_shared<serakki::RuntimeMemory>();
    serakki::EngineProfile profile(profile_memory, serakki::ProfileLevel::trace, 2);
    const auto trace_allocations = profile_memory->upstream().allocations;
    profile.record(serakki::ProfileOperation::move, 1, 5, 10, 100);
    profile.record(serakki::ProfileOperation::move, 2, 6, 20, 200);
    profile.record(serakki::ProfileOperation::move, 3, 7, 30, 300);
    const auto trace = profile.records();
    require(trace.first.size() + trace.second.size() == 2 && trace.first.front().tick == 2 &&
                trace.second.front().tick == 3 && profile.overwritten_records() == 1,
            "Bounded profile lost chronological order or hid dropped records");
    const auto &movement = profile.operation(serakki::ProfileOperation::move);
    require(movement.calls == 3 && movement.elapsed_ns == 60 && movement.work_units == 600 &&
                profile_memory->upstream().allocations == trace_allocations,
            "Profile attribution or preallocated recording is incorrect");
}
