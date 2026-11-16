#include "game_event/service/write_event.hpp"
#include "game_json/service/json_output.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/create_runtime_item.hpp"
#include "numeric_fixture.hpp"
#include <array>
#include <cmath>
#include <memory>
#include <stdexcept>
#include <string>
namespace {
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}
} // namespace
void run_output_tests() {
    auto engine = numeric_fixture::started();
    const auto retained =
        engine->command({{"op", "cheat.spawnItem"}, {"payload", {{"itemUid", 3}}}});
    serakki::JsonOutput output;
    serakki::append_applied(output, retained);
    const auto source = std::string(output.view());
    const auto parsed = numeric_fixture::Json::parse(source);
    require(!parsed.contains("state") && parsed.at("outcome").at("result").at("itemUid") == 3 &&
                parsed.at("outcome").at("result").at("revision").is_number(),
            "Command Item must contain numeric definition reference and dynamic fields only");
    const auto checkpoint = engine->snapshot();
    const auto item_id = checkpoint.state.item(0).id;
    auto removed = engine->command(
        {{"op", "cheat.removeItem"},
         {"payload",
          {{"origin", {{"kind", "tool"}}},
           {"item", {{"itemId", item_id}, {"revision", checkpoint.state.item(0).revision}}}}}});
    engine.reset();
    output.begin();
    serakki::append_applied(output, removed);
    const auto terminal = numeric_fixture::Json::parse(output.view());
    require(terminal.at("outcome").at("result").at("itemUid") == 1 &&
                !terminal.at("outcome").at("result").contains("item"),
            "Terminal receipt must survive session retirement without embedded authored metadata");
    output.begin();
    serakki::append_applied(output, retained);
    require(output.view() == source,
            "Retained response changed after calls/free/reusable output reset");
    std::weak_ptr<serakki::RuntimeMemory> retired_owner;
    auto captured = [&] {
        auto local = numeric_fixture::started();
        const auto world = local->snapshot();
        retired_owner = world.state.memory();
        return serakki::capture_item(world.state.item(0), world.state, world.state.memory());
    }();
    require(!retired_owner.expired() && captured->item.id == 2 && !captured->counters.empty(),
            "Terminal control block lost its last allocator lease");
    captured.reset();
    require(retired_owner.expired(), "Terminal final release retained its resource");
    output.begin();
    output.raw("[");
    output.unsigned_integer(9007199254740991ULL);
    output.raw(",");
    output.number(-0.0);
    output.raw("]");
    const auto number = numeric_fixture::Json::parse(output.view());
    require(number[0].get<std::uint64_t>() == 9007199254740991ULL &&
                std::signbit(number[1].get<double>()),
            "Numeric writer lost integer exactness or negative floating zero");
    {
        std::shared_ptr<serakki::RuntimeMemory> observer;
        std::weak_ptr<serakki::RuntimeMemory> retired_engine;
        {
            auto local = numeric_fixture::started();
            const auto applied =
                local->command({{"op", "simulation.advance"}, {"payload", {{"steps", 2}}}});
            require(applied.outcome.at("kind") == "ok", "Engine lifetime advance refused");
            const auto world = local->snapshot();
            observer = world.state.memory();
            retired_engine = observer;
            serakki::JsonOutput serialized;
            serakki::append_checkpoint(serialized, world, world.state.config());
            const auto world_bytes = std::string(serialized.view());
            serialized.begin();
            serakki::append_applied(serialized, applied);
            const auto applied_bytes = std::string(serialized.view());
            // Only the retained native receipts may pin the retired Engine's resource.
            observer.reset();
            local.reset();
            require(!retired_engine.expired(), "Retained Engine receipts lost their resource");
            serialized.begin();
            serakki::append_checkpoint(serialized, world, world.state.config());
            require(serialized.view() == world_bytes,
                    "Engine retirement changed its retained Checkpoint bytes");
            serialized.begin();
            serakki::append_applied(serialized, applied);
            require(serialized.view() == applied_bytes,
                    "Engine retirement changed its retained AppliedResult bytes");
            observer = retired_engine.lock();
            require(static_cast<bool>(observer), "Cannot observe retained Engine resource");
        }
        // This observer outlives every Engine/Config/receipt, so it can inspect
        // logical balance before releasing the pool itself.
        const auto requests = observer->requests();
        require(requests.live_bytes == 0 && requests.allocations == requests.deallocations,
                "Retired Engine and native receipts retained logical allocations");
        observer.reset();
        require(retired_engine.expired(), "Retired Engine retained its final memory owner");
    }
    {
        using namespace serakki;
        const auto initial_world = numeric_fixture::started()->snapshot();
        auto before_world = initial_world.state;
        const auto memory = before_world.memory();
        const auto &config = before_world.config();
        const auto removed_owner = before_world.item(0), disappeared_owner = before_world.item(1);
        RuntimeDraft edited(before_world, memory);
        edited.state.retire_item(0);
        edited.state.retire_item(0);
        RuntimeIdAllocator issuer(initial_world.identity_cursor);
        const auto born =
            create_runtime_item(edited, {1}, removed_owner.location(), config, issuer);
        static_cast<void>(edited.state.append_item(born));
        auto after_world = std::move(edited.state);
        // A real ID rewrite discards prepared metadata without changing the final payload.
        for (auto *world : {&before_world, &after_world}) {
            const auto handle = world->item_handle(0);
            const auto saved = world->item(handle);
            auto rewritten = saved;
            rewritten.id = 9'000'000;
            world->write_item(handle, rewritten);
            world->write_item(handle, saved);
        }
        const auto first_terminal = capture_item(removed_owner, before_world, memory);
        auto last_version = removed_owner;
        last_version.revision = issuer.issue();
        const auto last_terminal = capture_item(last_version, before_world, memory);
        const auto transient = issuer.issue();
        const auto change = [](RuntimeId id, int old_value, int new_value) {
            CounterState old_counter, new_counter;
            old_counter.value = *CounterNumber::from_number(old_value);
            new_counter.value = *CounterNumber::from_number(new_value);
            return EngineFact{GameEvent{CounterChanged{id, {1}, {10}, old_counter, new_counter}}};
        };
        const std::array<EngineFact, 9> facts{
            change(removed_owner.id, 5, 4),
            change(removed_owner.id, 4, 3),
            change(born.id, 5, 4),
            change(transient, 5, 4),
            GameEvent{ItemRemoved{first_terminal}},
            LifecycleSettled{removed_owner.id, removed_owner.item_uid, removed_owner.location(),
                             true, born.id},
            GameEvent{ItemRemoved{last_terminal}},
            LifecycleSettled{disappeared_owner.id, disappeared_owner.item_uid,
                             disappeared_owner.location(), true, 0},
            change(removed_owner.id, 3, 2)};
        const auto serialize = [&](const PagedArray<GameEvent> &events) {
            auto result = numeric_fixture::Json::array();
            for (std::size_t index = 0; index < events.size(); ++index)
                result.push_back(write_game_event(events.at(index), config));
            return result;
        };
        const auto cold = project_committed_facts(before_world, after_world, facts, memory);
        require(cold.size() == 6 &&
                    std::get<CounterChanged>(cold.at(0)).state.value.number() == 4 &&
                    std::get<CounterChanged>(cold.at(1)).state.value.number() == 3 &&
                    std::get<CounterChanged>(cold.at(2)).item_id == born.id &&
                    std::get<ItemRemoved>(cold.at(3)).snapshot->item.revision ==
                        last_version.revision &&
                    std::get<ItemDisappeared>(cold.at(4)).item_id == disappeared_owner.id &&
                    std::get<CounterChanged>(cold.at(5)).state.value.number() == 2,
                "Endpoint projection changed Counter order, transient membership, terminal dedup "
                "or successor visibility");
        const auto expected = serialize(cold);
        const auto frozen_before = write_state(before_world, config);
        const auto frozen_after = write_state(after_world, config);
        for (const bool warm_before : {false, true})
            for (const bool warm_after : {false, true}) {
                // Const lookup reads mutate each wrapper's own metadata, so these are separate
                // owners. NOLINTNEXTLINE(performance-unnecessary-copy-initialization)
                auto before = before_world, after = after_world;
                if (warm_before)
                    require(before.find_item(removed_owner.id).has_value(),
                            "Before priming failed");
                if (warm_after)
                    require(after.find_item(born.id).has_value(), "After priming failed");
                // Pin separately owned metadata after preparation, before projection reads it.
                // NOLINTNEXTLINE(performance-unnecessary-copy-initialization)
                const auto saved_before = before, saved_after = after;
                const auto saved_before_queries = saved_before.item_lookup_diagnostics().queries;
                const auto saved_after_queries = saved_after.item_lookup_diagnostics().queries;
                const auto events = project_committed_facts(before, after, facts, memory);
                require(
                    serialize(events) == expected && write_state(before, config) == frozen_before &&
                        write_state(after, config) == frozen_after &&
                        write_state(saved_before, config) == frozen_before &&
                        write_state(saved_after, config) == frozen_after &&
                        saved_before.item_lookup_diagnostics().queries == saved_before_queries &&
                        saved_after.item_lookup_diagnostics().queries == saved_after_queries,
                    "Independent endpoint readiness changed events, payloads or retained metadata");
            }
        const std::array<EngineFact, 1> before_fact{change(removed_owner.id, 5, 4)};
        auto incomplete_before = before_world;
        static_cast<void>(incomplete_before.append_item({}));
        require(
            project_committed_facts(incomplete_before, after_world, before_fact, memory).size() ==
                1,
            "Cold before membership read beyond its satisfied requested prefix");
        const RuntimeState empty_before(memory, before_world.config_owner());
        auto incomplete_after = after_world;
        static_cast<void>(incomplete_after.append_item({}));
        const std::array<EngineFact, 1> after_fact{change(born.id, 5, 4)};
        bool failed = false;
        try {
            static_cast<void>(
                project_committed_facts(empty_before, incomplete_after, after_fact, memory));
        } catch (const std::logic_error &) {
            failed = true;
        }
        require(failed,
                "Cold final membership hid an incomplete later row after a matching prefix");
    }
    {
        using namespace serakki;
        auto local = numeric_fixture::started();
        const auto before = local->snapshot();
        const auto owner = before.state.item(2);
        const auto paid = local->command({{"op", "production.start"},
                                          {"payload",
                                           {{"origin", {{"kind", "tool"}}},
                                            {"ownerItemId", owner.id},
                                            {"productionUid", 600}}}});
        const auto after = local->snapshot();
        require(paid.outcome.at("kind") == "ok" && after.state.jobs.size() == 1,
                "Job projection fixture must retain one real paid Job");
        const auto &job = after.state.jobs.at(0);
        const JobEvent live{owner.space, job.id, owner.id, owner.item_uid, job.production_uid};
        RuntimeIdAllocator issuer(after.identity_cursor);
        auto completed = live, aborted = live, transient = live;
        completed.job_id = issuer.issue();
        aborted.job_id = issuer.issue();
        transient.job_id = issuer.issue();
        // Reverse projection sees the newer live starts before either older terminal fact.
        const std::array<EngineFact, 8> facts{
            JobAdmitted{completed},
            GameEvent{JobCompleted{completed}},
            GameEvent{JobStarted{aborted}},
            GameEvent{JobAborted{aborted, JobAbortReason::player_cancelled}},
            JobAdmitted{transient},
            GameEvent{JobStarted{transient}},
            JobAdmitted{live},
            GameEvent{JobStarted{live}}};
        const std::array<GameEvent, 6> expected{
            JobStarted{completed}, JobCompleted{completed},
            JobStarted{aborted},   JobAborted{aborted, JobAbortReason::player_cancelled},
            JobStarted{live},      JobStarted{live}};
        const auto events =
            project_committed_facts(before.state, after.state, facts, after.state.memory());
        require(events.size() == expected.size(),
                "Job membership lost settled/live starts or retained transient starts");
        for (std::size_t index = 0; index < expected.size(); ++index)
            require(write_game_event(events.at(index), after.state.config()) ==
                        write_game_event(expected[index], after.state.config()),
                    "Whole-batch Job membership changed event order, payloads or duplicate starts");
    }
}
