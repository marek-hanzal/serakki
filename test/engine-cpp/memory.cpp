#include "engine_profile/service/engine_profile.hpp"
#include "game_runtime/service/runtime_state.hpp"
#include "runtime_memory/service/paged_array.hpp"
#include "runtime_memory/service/receipt_store.hpp"

#include <array>
#include <cstdint>
#include <memory>
#include <stdexcept>
#include <vector>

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
            constexpr std::uint32_t population = 600;
            serakki::PagedArray<Item, 8> world(memory);
            for (std::uint32_t index = 0; index < population; ++index) {
                world.push_back({index, 1});
            }
            const auto original = world;
            {
                auto outer = world;
                outer.set(0, {0, 5});
                auto rejected = outer;
                rejected.set(0, {0, 99});
                rejected.push_back({population, 99});
                require(outer.at(0).counter == 5 && outer.size() == population,
                        "Rejected nested writes escaped to their parent");
                world = outer;
                outer.set(0, {0, 6});
                require(world.at(0).counter == 5,
                        "Copy assignment shared subsequent mutable writes");
            }
            require(original.at(0).counter == 1 && world.at(0).counter == 5,
                    "Published write mutated a retained predecessor");
            world.push_back(world.at(0));
            require(world.at(population).counter == 5, "Aliased append lost its captured value");
            world.pop_back();

            {
                auto shifted = world;
                std::vector<Item> expected;
                expected.reserve(world.size());
                for (std::size_t index = 0; index < world.size(); ++index)
                    expected.push_back(world.at(index));
                for (const auto index : std::array<std::size_t, 3>{7, 255, 511}) {
                    shifted.erase_at(index);
                    expected.erase(expected.begin() + static_cast<std::ptrdiff_t>(index));
                }
                require(shifted.size() == expected.size() && world.size() == population,
                        "Cross-Page erasure changed a retained population");
                for (std::size_t index = 0; index < expected.size(); ++index)
                    require(shifted.at(index).identity == expected[index].identity &&
                                shifted.at(index).counter == expected[index].counter &&
                                world.at(index).identity == index,
                            "Cross-Branch erasure lost stable order or mutated its predecessor");
            }

            // Rejected drafts touch distant directory branches while the original stays alive.
            // A leak or failure to recycle would keep increasing upstream allocations.
            const auto churn = [&world](std::uint32_t attempts) {
                for (std::uint32_t index = 0; index < attempts; ++index) {
                    auto rejected = world;
                    rejected.set(0, {0, static_cast<std::int32_t>(index)});
                    rejected.set(population - 1,
                                 {population - 1, static_cast<std::int32_t>(index)});
                    rejected.push_back({index, 0});
                    require(world.size() == population && world.at(0).counter == 5 &&
                                world.at(population - 1).counter == 1,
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
        {
            serakki::PagedArray<std::shared_ptr<std::uint32_t>, 1> handles(memory);
            for (std::uint32_t index = 0; index < 32; ++index)
                handles.push_back(std::make_shared<std::uint32_t>(index));
            const auto small = handles;
            for (std::uint32_t index = 32; index < 65; ++index)
                handles.push_back(std::make_shared<std::uint32_t>(index));
            handles.prepare_write(31);
            handles.set(31, std::make_shared<std::uint32_t>(310));
            require(small.size() == 32 && *small.at(31) == 31 && *handles.at(31) == 310,
                    "Directory promotion corrupted a retained small predecessor");
            const auto retained = handles;
            // A shared directory can hide a pointee owner until the addressed path detaches.
            handles.prepare_write(32);
            require(handles.at(32).use_count() > 1,
                    "Write preparation hid a retained pointee owner");
            auto replacement = std::make_shared<std::uint32_t>(*handles.at(32));
            handles.set(32, replacement);
            *replacement = 999;
            require(*retained.at(32) == 32 && *handles.at(32) == 999,
                    "Detached owning handle mutated a retained predecessor");
            {
                auto shifted = retained;
                shifted.erase_at(31);
                for (std::size_t index = 0; index < shifted.size(); ++index)
                    require(shifted.at(index) == retained.at(index < 31 ? index : index + 1),
                            "Page1 erasure changed an owning value across directory branches");
                const auto before_erase = shifted;
                shifted.erase_at(0);
                shifted.erase_at(shifted.size() - 1);
                require(*shifted.at(0) == 1 && *shifted.at(shifted.size() - 1) == 63 &&
                            *before_erase.at(0) == 0 && *before_erase.at(63) == 64 &&
                            *retained.at(31) == 310,
                        "Owning erasure released or moved a retained snapshot value");
            }
            const auto before_tail = handles;
            while (handles.size() > 31)
                handles.pop_back();
            handles.push_back(handles.at(0));
            handles.push_back(std::make_shared<std::uint32_t>(700));
            require(handles.size() == 33 && *handles.at(31) == 0 && *handles.at(32) == 700 &&
                        before_tail.size() == 65 && *before_tail.at(32) == 999 &&
                        *retained.at(32) == 32,
                    "Directory retirement/regrowth corrupted a retained owning value");
            while (handles.size() != 0)
                handles.pop_back();
            handles.push_back(std::make_shared<std::uint32_t>(901));
            require(handles.size() == 1 && *handles.at(0) == 901 && before_tail.size() == 65 &&
                        *before_tail.at(32) == 999 && *small.at(31) == 31,
                    "Large-to-empty reuse corrupted a retained directory");
        }
        require(memory->requests().live_bytes == 0,
                "Retired directory branches retained owning payload storage");
    }

    {
        auto memory = std::make_shared<serakki::RuntimeMemory>();
        serakki::PagedArray<std::shared_ptr<std::uint32_t>, 8> handles(memory);
        for (std::uint32_t index = 0; index < 265; ++index)
            handles.push_back(std::make_shared<std::uint32_t>(index));
        const std::weak_ptr retired = handles.at(3);
        {
            const auto retained = handles;
            handles.erase_at(3);
            for (std::size_t index = 0; index < handles.size(); ++index)
                require(handles.at(index) == retained.at(index < 3 ? index : index + 1),
                        "In-Page owning shift changed canonical values or snapshot ownership");
            require(handles.find_index(retained.at(264)) == 263 &&
                        !handles.find_index(std::shared_ptr<std::uint32_t>{}),
                    "Handle search lost a partial tail or searched beyond live population");
            handles.erase_at(255);
            handles.erase_at(handles.size() - 1);
            require(*retained.at(3) == 3 && !retired.expired() &&
                        *handles.at(handles.size() - 1) == 263,
                    "Cross-Branch owning erase corrupted a pinned parent or the tail");
        }
        require(retired.expired(), "Erased owning payload survived in a hidden tail slot");
    }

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
