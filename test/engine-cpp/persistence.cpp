#include "game_config/schema/game_config.hpp"
#include "game_persistence/service/read_state.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/create_runtime_item.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "game_start/service/start.hpp"
#include "outcome/service/execute_table.hpp"
#include "runtime_identity/service/issue_identity.hpp"
#include "space/service/resolve_space_instance.hpp"

#include <array>
#include <memory>
#include <nlohmann/json.hpp>
#include <stdexcept>
#include <string_view>

namespace {

using namespace serakki;
using Json = nlohmann::ordered_json;
constexpr std::string_view home = R"(["global","home"])";
constexpr std::string_view bag = R"(["inventory","a","bag"])";

void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}
bool same_json(const Json &first, const Json &second) {
    // JS deep equality ignores object key order; issue arrays remain ordered.
    return nlohmann::json(first) == nlohmann::json(second);
}
Json config_source() {
    return Json::parse(R"({
      "items":{"machine":{"uid":"machine","title":"Machine","ui":"detail","trigger":"open",
        "artwork":{"scale":1,"materialUid":"fixture","condition":"lit"},"conditions":[],
        "counters":[{"uid":"charge","initial":3,"min":0,"max":10}],
        "interval":[{"uid":"pulse","intervalMs":1000,"outcome":[]}],
        "production":{"lines":[{"uid":"make","runtimeMs":1000,"input":[],"outcome":[]}]}}},
      "spaces":[{"uid":"home","width":3,"height":3,"mask":[{"x":1,"y":1}],"board":[]},
                {"uid":"bag","width":2,"height":2,"mask":[],"board":[]}],
      "start":{"time":720,"currentSpaceUid":"home","initialSpaceUids":["home"]},
      "atmospheres":[{"uid":"day","lighting":{"phases":[]}}],
      "counters":[{"uid":"charge"}],"groups":[],"music":{"playlists":{"quiet":[]}}
    })");
}
Json saved_source() {
    return {
        {"time", 719.99995},
        {"cheats", {{"everEnabled", true}, {"speedUpGameplay", false}}},
        {"currentSpace", home},
        {"previousSpace", bag},
        {"currentPlaylistUid", "quiet"},
        {"spaceUidByInstance", {{std::string(home), "home"}, {std::string(bag), "bag"}}},
        {"items",
         Json::array({{{"id", "a"},
                       {"itemUid", "machine"},
                       {"location", {{"space", home}, {"position", {{"x", 0}, {"y", 0}}}}},
                       {"counters", {{"charge", {{"value", 3.456}, {"min", 0}, {"max", 10}}}}},
                       {"inventories", {{"bag", bag}}},
                       {"schedule", {{"pulse", {{"remainingMs", 750}, {"pulseSequence", 4}}}}},
                       {"interactionSequence", 0}}})},
        {"jobs", Json::array({{{"id", "paid"},
                               {"ownerItemId", "a"},
                               {"productionUid", "make"},
                               {"durationMs", 1000},
                               {"remainingMs", 500}}})},
        {"atmosphereBySpace",
         {{std::string(home),
           {{"atmosphereUid", "day"},
            {"transition", {{"fromAtmosphereUid", "day"}, {"duration", 1}, {"elapsed", 0.5}}}}}}}};
}
template <typename Operation> EngineError rejected(Operation operation) {
    try {
        operation();
    } catch (const EngineError &error) {
        return error;
    }
    throw std::runtime_error("Invalid original save must reject admission");
}

// A narrowed external coordinate can silently teleport a saved Item. Rejection
// must retain the wide address and consume only the revisions reached by restore.
void original_restore_admission() {
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config{config_source(), symbols, memory};
    const auto vocabulary = symbols->size();
    auto source = saved_source();
    source["items"][0]["location"]["position"]["x"] = 256;
    RuntimeIdentity wide{"wide", memory};
    const auto error =
        rejected([&] { static_cast<void>(read_state(source, config, wide, memory, symbols)); });
    require(error.tag() == DomainTag::runtime_invalid &&
                same_json(
                    error.data().at("result").at("issues"),
                    Json::array(
                        {{{"type", "location:unavailable"},
                          {"itemId", "a"},
                          {"location", {{"space", home}, {"position", {{"x", 256}, {"y", 0}}}}}}})),
            "Ingress must report the original wide coordinate before compaction");
    require(issue_identity(wide).text() == "wide:2",
            "Semantic restore failure must retain revision consumption");

    source = saved_source();
    source["items"][0]["counters"]["charge"]["min"] = nullptr;
    RuntimeIdentity intrinsic{"intrinsic", memory};
    static_cast<void>(rejected(
        [&] { static_cast<void>(read_state(source, config, intrinsic, memory, symbols)); }));
    require(issue_identity(intrinsic).text() == "intrinsic:1",
            "Explicit null must reject before all hydration draws");
    source = saved_source();
    auto absent = source["items"][0];
    absent["id"] = "b";
    absent["itemUid"] = "missing_from_save";
    source["items"].push_back(absent);
    RuntimeIdentity definitions{"definitions", memory};
    const auto missing = rejected(
        [&] { static_cast<void>(read_state(source, config, definitions, memory, symbols)); });
    require(missing.tag() == DomainTag::item_not_found &&
                issue_identity(definitions).text() == "definitions:2",
            "Restore must resolve each exact definition immediately before its draw");
    require(symbols->size() == vocabulary,
            "Rejected save names must not expand immutable Config vocabulary");

    source = saved_source();
    source["currentSpace"] = R"(["global","bag"])";
    source.erase("previousSpace");
    source["items"] = Json::array();
    source["jobs"] = Json::array();
    source["spaceUidByInstance"] = {{R"(["global","bag"])", "bag"}};
    source.erase("atmosphereBySpace");
    RuntimeIdentity homeless{"homeless", memory};
    const auto missing_home =
        rejected([&] { static_cast<void>(read_state(source, config, homeless, memory, symbols)); });
    require(
        same_json(missing_home.data().at("result").at("issues"),
                  Json::array({{{"type", "space:inventory"},
                                {"space", home},
                                {"path", Json::array({"spaceUidByInstance", home})},
                                {"reason", "uninitialized-instance"}}})),
        "Restore must retain the exact initialized home required by later Inventory navigation");
}

// Removing one Item must preserve a complete terminal receipt without pinning
// unrelated world pages, and its final shared control block must retain the pool.
void portable_and_retained_terminal() {
    CountingMemoryResource upstream;
    std::weak_ptr<RuntimeMemory> lease;
    std::shared_ptr<const CapturedItem> terminal;
    {
        auto memory = std::make_shared<RuntimeMemory>(&upstream);
        lease = memory;
        auto symbols = std::make_shared<SymbolTable>(memory);
        GameConfig config{config_source(), symbols, memory};
        auto source = saved_source();
        source["entrySeen"] = true;
        source["items"][0]["itemHoldId"] = "held";
        auto checkpoint = read_checkpoint({{"sequence", 7}, {"state", source}},
                                          {{"a", "revision:initial"}}, config, memory, symbols);
        const auto &item = checkpoint.state.item(0);
        terminal = capture_item(item, checkpoint.state, memory);
        auto portable = write_state(checkpoint.state, config);
        require(!portable.at("items")[0].contains("itemHoldId") &&
                    !portable.at("items")[0].contains("revision"),
                "Portable state must omit transient holds and session revisions");
        require(portable.at("time") == 720 &&
                    portable.at("items")[0].at("counters").at("charge").at("value") == 3.46,
                "Original numeric receipts must canonicalize before hydration");
        auto expected = portable.at("items")[0];
        expected.erase("itemUid");
        expected["item"] = config.source().at("items").at("machine");
        expected["revision"] = "revision:initial";
        expected["itemHoldId"] = "held";
        require(
            same_json(write_terminal_item(*terminal, config), expected) &&
                same_json(write_runtime_item(item, checkpoint.state, config), expected),
            "Terminal snapshots must retain exact authored source, receipts, revision and hold");
        RuntimeIdentity restore{"restore", memory};
        auto restored = read_state(portable, config, restore, memory, symbols);
        require(same_json(write_state(restored, config), portable) &&
                    restored.item(0).revision.text() == "revision:restore:1" &&
                    restored.item(0).is_available(),
                "Save/load must retain paid work and receipts while replacing session revisions");
        require(same_json(write_checkpoint(checkpoint, config),
                          Json{{"sequence", 7}, {"state", portable}}),
                "Checkpoint output must use the same portable state projection");
    }
    require(!lease.expired() && terminal->item.id.text() == "a" && terminal->counters.size() == 1 &&
                terminal->inventories.at(0).instance.text() == bag &&
                terminal->schedules.at(0).remaining_ms == 750,
            "Terminal receipt must survive retirement of its creator and world");
    terminal.reset();
    require(lease.expired() && upstream.counters().live_bytes == 0,
            "Final terminal payload and shared control block must release their last pool lease "
            "safely");
}

// Restore already retains incoming property order. Fresh receipt producers must
// preserve that same portable contract, including a later transferred numeric key.
void produced_record_order() {
    constexpr std::array<std::string_view, 7> authored{"z",  "a",          "10",        "2",
                                                       "01", "4294967295", "4294967294"};
    const auto expected = Json::array({"2", "10", "4294967294", "z", "a", "01", "4294967295"});
    const auto keys = [](const Json &record) {
        auto result = Json::array();
        for (auto entry = record.begin(); entry != record.end(); ++entry)
            result.push_back(entry.key());
        return result;
    };
    auto source = config_source();
    source["counters"] = Json::array();
    source["items"]["machine"]["counters"] = Json::array();
    for (const auto key : authored) {
        source["counters"].push_back({{"uid", key}});
        source["items"]["machine"]["counters"].push_back(
            {{"uid", key}, {"initial", 3}, {"min", 0}});
        source["spaces"].push_back({{"uid", key},
                                    {"width", 2},
                                    {"height", 2},
                                    {"mask", Json::array()},
                                    {"board", Json::array()}});
    }
    source["items"]["machine"]["counters"].push_back({{"uid", "z"}, {"initial", 5}, {"min", 0}});
    source["items"]["successor"] = source["items"]["machine"];
    source["items"]["successor"]["uid"] = "successor";
    auto &successor = source["items"]["successor"]["counters"];
    successor.erase(successor.begin() + 3);
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config{std::move(source), symbols, memory};
    const auto symbol = [&](std::string_view text) {
        const auto found = symbols->find(text);
        if (!found)
            throw std::logic_error("Synthetic record identity must be compiled");
        return *found;
    };
    RuntimeIdentity identity{"records", memory};
    RuntimeDraft draft{from_config(config, memory, symbols), memory};
    start_game(draft, config, identity);
    const auto handle = append_item(draft, create_runtime_item(draft, symbol("machine"),
                                                               {IdentityText{home, memory}, {0, 0}},
                                                               config, identity));
    const auto owner = draft.state.item(handle).id;
    auto portable = write_state(draft.state, config);
    require(keys(portable.at("items")[0].at("counters")) == expected &&
                portable.at("items")[0].at("counters").at("z").at("value") == 5,
            "Fresh Counter keys must keep integer prefix and first insertion on overwrite");
    for (const auto key : authored) {
        const auto opened = resolve_space_instance(draft, symbol(key), owner, config, identity);
        require(opened.has_value() && opened->has_value(),
                "Synthetic owned Inventory must initialize through its actual producer");
    }
    portable = write_state(draft.state, config);
    require(keys(portable.at("items")[0].at("inventories")) == expected,
            "Initialized Inventory keys must retain numeric prefix and ordinary insertion order");
    const auto facts = draft.state;
    const auto &subject = facts.item(0);
    const TableContext context{subject.item_uid,   facts, subject, subject.location(),
                               subject.location(), facts, {}};
    PreparedTable table{facts, context, memory};
    table.outcomes.push_back(ResolvedReplace{owner, symbol("successor")});
    table.outcomes.push_back(ResolvedCounterTransfer{owner, symbol("2")});
    ConditionEvaluator conditions{config, memory};
    MaterialAllocationScratch materials{memory.get()};
    MovePathScratch moves{memory.get()};
    SeededRandom random{"record-transfer", memory};
    const auto result =
        execute_table(draft, table, config, identity, conditions, materials, moves, random);
    portable = write_state(draft.state, config);
    require(result.has_value() && draft.state.item_count() == 1 &&
                portable.at("items")[0].at("itemUid") == "successor" &&
                keys(portable.at("items")[0].at("counters")) == expected,
            "Replace followed by CounterTransfer must insert a new numeric key in its prefix");
}

} // namespace

void run_persistence_tests() {
    original_restore_admission();
    portable_and_retained_terminal();
    produced_record_order();
}
