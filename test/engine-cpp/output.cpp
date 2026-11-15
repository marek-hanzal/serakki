#include "game_json/service/json_output.hpp"
#include "game_persistence/service/write_state.hpp"
#include "numeric_fixture.hpp"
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
}
