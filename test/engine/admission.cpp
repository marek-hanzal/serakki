#include "game_error/error/failure.hpp"
#include "session/service/engine.hpp"
#include "support/wire_fixture.hpp"
#include "world_admission/service/world_admission.hpp"

#include <cmath>
#include <stdexcept>
#include <string_view>

namespace {
    using namespace serakki::test;
    using namespace serakki;

    void require(bool value, const char *message) {
        if (!value)
            throw std::runtime_error(message);
    }

    Fixture authored() {
        return Fixture{
            {"items",
             {{"1",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"groups", Fixture::array({20, 20, 999})},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 9}, {"min", 0}, {"max", 10}}})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}}
                   )}}},
                {"interval",
                 Fixture::array(
                     {{{"uid", 30},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome", Fixture::array()}}}
                 )}}},
              {"2", {{"ui", "detail"}, {"trigger", "open"}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 100},
                   {"width", 4},
                   {"height", 4},
                   {"mask", Fixture::array({{{"x", 1}, {"y", 1}}})},
                   {"board", Fixture::array()}},
                  {{"uid", 101}, {"width", 4}, {"height", 4}, {"board", Fixture::array()}}}
             )},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"groups", Fixture::array({{{"uid", 20}}})},
            {"atmospheres",
             Fixture::array({{{"uid", 200}, {"lighting", {{"phases", Fixture::array()}}}}})},
            {"music", {{"playlists", {{"300", Fixture::object()}}}, {"defaultPlaylistUid", 300}}},
            {"start",
             {{"currentSpaceUid", 100},
              {"time", 1500},
              {"initialSpaceUids", Fixture::array({100})}}}};
    }

    Fixture checkpoint() {
        return Fixture{
            {"sequence", 9},
            {"identityCursor", 7},
            {"random", Fixture::array({1, 2, 3, 4})},
            {"state",
             {{"time", 0},
              {"entrySeen", true},
              {"cheats", {{"everEnabled", true}, {"speedUpGameplay", false}}},
              {"currentSpace", 1},
              {"spaces",
               Fixture::array(
                   {{{"id", 1}, {"ownerId", 0}, {"creatingDef", 100}, {"activeDef", 100}}}
               )},
              {"items",
               Fixture::array(
                   {{{"id", 2},
                     {"revision", 3},
                     {"itemHoldId", 4},
                     {"itemUid", 1},
                     {"location", {{"space", 1}, {"position", {{"x", 0}, {"y", 0}}}}},
                     {"counters", Fixture::object()},
                     {"schedule", {{"30", {{"remainingMs", 333}}}}}},
                    {{"id", 5},
                     {"revision", 6},
                     {"itemUid", 2},
                     {"location", {{"space", 1}, {"position", {{"x", 1}, {"y", 0}}}}}}}
               )},
              {"jobs",
               Fixture::array(
                   {{{"id", 7},
                     {"ownerItemId", 2},
                     {"productionUid", 40},
                     {"durationMs", 777},
                     {"remainingMs", 0}}}
               )},
              {"atmosphereBySpace",
               {{"1",
                 {{"atmosphereUid", 200},
                  {"transition",
                   {{"fromAtmosphereUid", 200}, {"duration", 1}, {"elapsed", 0.0000001}}}}}}}}}};
    }

    Failure rejection(const Fixture &source, const Catalog &catalog) {
        try {
            static_cast<void>(WorldAdmission::checkpoint(FixtureInput(source), catalog));
        } catch (const Failure &failure) {
            return failure;
        }
        throw std::runtime_error("Malformed admission fixture was accepted");
    }
} // namespace

// The existing 22 shadow cases own the public intrinsic matrix. This scenario
// protects the new checked-image boundary: no fresh defaults/startup reads,
// exact optional receipts, ordered structural/semantic/cursor failures and wide
// cells that cannot be safely represented by the trusted grid before admission.
void run_admission_tests() {
    // A safe-53 wire number must not wrap through wasm32 size_t into an
    // accepted, differently sized profiling allocation.
    for (const auto capacity : {UINT64_C(1048577), UINT64_C(4294967296), UINT64_C(4294967297)}) {
        bool refused = false;
        try {
            static_cast<void>(Engine::create(FixtureInput(
                {{"config", authored()},
                 {"preferences", {{"simpleMode", false}, {"cheats", false}}},
                 {"initial", {{"kind", "new"}, {"random", Fixture::array({1, 2, 3, 4})}}},
                 {"diagnostics", {{"profile", "trace"}, {"traceCapacity", capacity}}}}
            )));
        } catch (const Failure &failure) {
            refused =
                failure.wire_code() == static_cast<std::uint32_t>(FailureWireCode::invalid_message);
        }
        require(refused, "Profile capacity admission must precede platform-sized conversion");
    }
    const Catalog catalog{FixtureInput(authored())};
    auto unseen_source = checkpoint();
    unseen_source["state"].erase("entrySeen");
    const auto unseen = WorldAdmission::checkpoint(FixtureInput(unseen_source), catalog);
    require(
        !unseen.world.values().entry_seen,
        "The current State contract admits omitted entry acknowledgement as unseen"
    );
    unseen_source["state"]["entrySeen"] = 1;
    require(
        rejection(unseen_source, catalog).wire_code() ==
            static_cast<std::uint32_t>(FailureWireCode::invalid_runtime),
        "An explicitly supplied entry acknowledgement must still be boolean"
    );
    auto source = checkpoint();
    auto admitted = WorldAdmission::checkpoint(FixtureInput(source), catalog);
    const auto &image = admitted.world.values();
    require(
        !catalog.startup().time && &admitted.world.catalog() == &catalog && admitted.cursor == 7 &&
            admitted.sequence == 9 && image.time.units() == 0 && image.entry_seen &&
            image.cheats_ever_enabled && !image.speed_up && !image.playlist,
        "Restore admission must bind its Catalog without reading startup time or applying "
        "configured scalar defaults"
    );
    const auto &counters = image.items[0].counters;
    const auto &schedule = image.items[0].schedule;
    require(
        image.items[0].hold == 4 && counters && counters->empty() && !image.items[1].counters &&
            schedule && schedule->front().remaining_ms == 333 && image.jobs[0].duration_ms == 777 &&
            image.jobs[0].remaining_ms == 0,
        "Restore must preserve empty/absent Counter sets, held Self, arbitrary timer phase and "
        "actual paid duration"
    );
    require(
        image.atmospheres && image.atmospheres->front().transition &&
            image.atmospheres->front().transition->elapsed == 0.0000001,
        "An active fractional atmosphere phase must not round or credit during admission"
    );
    source["state"]["atmosphereBySpace"]["1"]["transition"]["elapsed"] = -0.0;
    auto negative_zero = WorldAdmission::checkpoint(FixtureInput(source), catalog);
    const auto &negative_atmospheres = negative_zero.world.values().atmospheres;
    if (!negative_atmospheres)
        throw std::runtime_error("Negative-zero atmosphere fixture lost its map");
    const auto &negative_transition = negative_atmospheres->front().transition;
    if (!negative_transition)
        throw std::runtime_error("Negative-zero atmosphere fixture lost its transition");
    require(
        std::signbit(negative_transition->elapsed),
        "Raw atmosphere elapsed must preserve admitted negative zero"
    );
    source["state"]["atmosphereBySpace"] = Fixture::object();
    auto empty_map = WorldAdmission::checkpoint(FixtureInput(source), catalog);
    const auto &empty_atmospheres = empty_map.world.values().atmospheres;
    require(
        empty_atmospheres && empty_atmospheres->empty(),
        "An explicitly empty atmosphere map must remain present"
    );
    source["state"].erase("atmosphereBySpace");
    auto absent_map = WorldAdmission::checkpoint(FixtureInput(source), catalog);
    require(
        !absent_map.world.values().atmospheres,
        "An omitted atmosphere map must not be synthesized"
    );

    source = checkpoint();
    source["state"]["items"][1]["itemUid"] = 999;
    source["state"]["items"][1]["id"] = 2;
    auto error = rejection(source, catalog);
    require(
        error.tag() == FailureTag::item && wire_reference(wire_failure(error), FailureField::item_uid) == 999,
        "A missing Item definition must precede that row's duplicate-role failure"
    );
    source = checkpoint();
    source["identityCursor"] = 0;
    source["state"]["items"][1]["location"]["position"] = {{"x", 1}, {"y", 1}};
    error = rejection(source, catalog);
    require(
        error.tag() == FailureTag::runtime &&
            wire_failure(error).at("result").at("issues")[0].at("type") == "location:unavailable",
        "A semantic placement issue must precede the later saved-cursor envelope check"
    );
    source = checkpoint();
    source["identityCursor"] = 0;
    error = rejection(source, catalog);
    require(
        !error.tag() && std::string_view(error.what()) == "Invalid numeric checkpoint.",
        "A cursor below otherwise admitted live roles must reject at the checkpoint boundary"
    );

    source = checkpoint();
    source["state"]["items"][1]["schedule"] = Fixture::object();
    error = rejection(source, catalog);
    require(
        error.tag() == FailureTag::runtime &&
            wire_failure(error).at("result").at("issues")[0].at("reason") == "unexpected-state",
        "An explicitly empty schedule on an unscheduled definition is unexpected state"
    );
    source = checkpoint();
    source["state"]["items"][0].erase("schedule");
    error = rejection(source, catalog);
    require(
        error.tag() == FailureTag::runtime &&
            wire_failure(error).at("result").at("issues")[0].at("reason") == "missing-state",
        "A scheduled definition requires its actual saved receipt set"
    );

    source = checkpoint();
    source["state"]["jobs"][0]["ownerItemId"] = 999;
    error = rejection(source, catalog);
    require(
        error.tag() == FailureTag::runtime &&
            wire_failure(error).at("result").at("issues")[0] ==
                Fixture({{"type", "job:owner-missing"}, {"jobId", 7}, {"ownerItemId", 999}}),
        "Paid restore requires a living Item owner, independently of spent material identities"
    );
    source = checkpoint();
    source["state"]["jobs"][0]["productionUid"] = 999;
    error = rejection(source, catalog);
    require(
        error.tag() == FailureTag::runtime &&
            wire_failure(error).at("result").at("issues")[0] == Fixture(
                                                                    {{"type", "job:line-missing"},
                                                                     {"jobId", 7},
                                                                     {"ownerItemId", 2},
                                                                     {"productionUid", 999}}
                                                                ),
        "A restored paid Job must reference a recipe on its actual owner definition"
    );
    source = checkpoint();
    source["state"]["jobs"][0]["remainingMs"] = 778;
    error = rejection(source, catalog);
    require(
        error.tag() == FailureTag::runtime && wire_failure(error).at("result").at("issues")[0] ==
                                                  Fixture(
                                                      {{"type", "job:time-invalid"},
                                                       {"jobId", 7},
                                                       {"durationMs", 777},
                                                       {"remainingMs", 778},
                                                       {"reason", "remaining-exceeds-duration"}}
                                                  ),
        "Restore accepts captured paid durations but rejects remaining work above that duration"
    );
    source = checkpoint();
    source["identityCursor"] = 8;
    auto duplicate_job = source["state"]["jobs"][0];
    duplicate_job["id"] = 8;
    source["state"]["jobs"].push_back(duplicate_job);
    error = rejection(source, catalog);
    require(
        !error.tag() && std::string_view(error.what()) == "Job owner has multiple active Jobs.",
        "Distinct issued Job identities cannot admit multiple paid Jobs on one owner"
    );

    source = checkpoint();
    source["state"]["items"][0]["revision"] = 1;
    error = rejection(source, catalog);
    require(
        !error.tag() && std::string_view(error.what()) ==
                            "Live runtime identities must be unique positive safe integers.",
        "Space, Item, revision, hold and Job roles must share one issued namespace"
    );
    source = checkpoint();
    source["identityCursor"] = 8;
    source["state"]["spaces"].push_back(
        {{"id", 8}, {"ownerId", 3}, {"creatingDef", 101}, {"activeDef", 101}}
    );
    error = rejection(source, catalog);
    require(
        std::string_view(error.what()) == "Inventory Space owner is missing.",
        "A revision role must never satisfy an Inventory Item owner reference"
    );
    source["state"]["spaces"][1]["ownerId"] = 2;
    source["state"]["items"][0]["location"]["space"] = 8;
    error = rejection(source, catalog);
    require(
        std::string_view(error.what()) == "Inventory ownership contains a cycle.",
        "Whole-state admission must reject self-containing ownership before index construction"
    );

    source = checkpoint();
    for (auto &item : source["state"]["items"])
        item["location"]["position"] = {{"x", 256}, {"y", 0}};
    error = rejection(source, catalog);
    const auto issues = wire_failure(error).at("result").at("issues");
    require(
        issues.size() == 3 && issues[0].at("type") == "location:unavailable" &&
            issues[1].at("type") == "location:unavailable" &&
            issues[2].at("type") == "location:occupied" &&
            issues[2].at("itemIds") == Fixture::array({2, 5}) &&
            issues[2].at("location").at("position").at("x") == 256,
        "Wide geometry and collision issues must retain exact coordinates and first-occupant "
        "order"
    );
    source = checkpoint();
    source["state"]["extra"] = false;
    error = rejection(source, catalog);
    require(
        !error.tag() && std::string_view(error.what()) == "Invalid numeric checkpoint.",
        "Unknown state keys must fail strict checkpoint shape admission"
    );
}
