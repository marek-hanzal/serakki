#include "game_persistence/service/write_state.hpp"
#include "numeric_fixture.hpp"
#include <stdexcept>
namespace {
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}

void late_branch_rollback_with_owned_release() {
    using namespace serakki;
    auto source = numeric_fixture::config();
    source["items"]["1"]["interactions"] = numeric_fixture::Json::parse(
        R"([{"uid":500,"on":"apply","selector":{"type":"item","itemUid":2},
      "dragged":{"type":"roll","available":311,"roll":[{"chance":0.5,"outcome":[{"type":"counter","counterUid":10,"delta":-1}]}]},
      "receiver":{"type":"sequence","outcome":[{"type":"item","subject":"item","itemUid":3,"quantity":{"min":4294967296,"max":4294967296}}]}}])");
    source["items"]["1"]["conditions"].push_back(numeric_fixture::Json::parse(
        R"({"uid":311,"root":{"type":"range","min":1,"query":{"selector":{"type":"item","itemUid":2},"distance":"close"}}})"));
    auto engine = numeric_fixture::started(source);
    const numeric_fixture::Json reference = {
        {"itemId", 2},
        {"itemUid", 1},
        {"location", {{"space", 1}, {"position", {{"x", 0}, {"y", 0}}}}}};
    const auto acquired = numeric_fixture::apply(*engine, "interaction.hold", reference);
    require(acquired.at("outcome").at("result").at("holdId") == 11,
            "Owned release fixture hold failed");
    const auto before = engine->snapshot();
    const auto dropped =
        numeric_fixture::apply(*engine, "interaction.drop",
                               {{"kind", "semantic"},
                                {"itemHoldId", 11},
                                {"source", reference},
                                {"target",
                                 {{"kind", "slot"},
                                  {"location", {{"space", 1}, {"position", {{"x", 1}, {"y", 0}}}}},
                                  {"occupant", {{"itemId", 4}, {"itemUid", 2}}}}}});
    const auto after = engine->snapshot();
    const auto handle = after.state.find_item(2);
    if (!handle)
        throw std::runtime_error("Blocked source was retired");
    const auto &actor = after.state.item(*handle);
    const auto *counter = after.state.counter(actor, {10});
    auto expected = SeededRandom(before.random);
    static_cast<void>(expected.next_f64());
    require(dropped.at("outcome").at("result").at("kind") == "reject" &&
                dropped.at("outcome").at("result").at("reason") == "blocked" &&
                dropped.at("events").empty() && !actor.hold_id && actor.revision == 3 && counter &&
                counter->value.number() == 5 && after.state.find_item(4) &&
                after.identity_cursor == 13 && after.sequence == before.sequence + 1 &&
                after.random == expected.words(),
            "Late branch rejection must retain only owned release/shared draw and consumed IDs");
    const auto next = numeric_fixture::apply(*engine, "interaction.hold", reference);
    require(next.at("outcome").at("result").at("holdId") == 14,
            "Rejected acknowledgements must remain consumed");
    static_cast<void>(
        numeric_fixture::apply(*engine, "interaction.release", {{"itemId", 2}, {"holdId", 11}}));
    require(engine->snapshot().state.item(0).hold_id == 14,
            "Late old cleanup released successor hold");
    auto direct = numeric_fixture::started(source);
    const auto original = direct->snapshot();
    const auto rejected = numeric_fixture::apply(
        *direct, "internal.applyReceive",
        {{"sourceItemId", 2}, {"sourceRevision", 3}, {"targetItemId", 4}, {"targetRevision", 5}});
    const auto rolled_back = direct->snapshot();
    require(rejected.at("outcome").at("kind") == "error" && rejected.at("events").empty() &&
                rolled_back.sequence == original.sequence &&
                rolled_back.random == original.random && rolled_back.identity_cursor == 12 &&
                write_state(rolled_back.state, rolled_back.state.config()) ==
                    write_state(original.state, original.state.config()),
            "Fatal outer Apply/Receive must roll first branch and RNG back while preserving "
            "consumed IDs");
}
} // namespace
void run_interaction_tests() {
    late_branch_rollback_with_owned_release();
    auto walking_source = numeric_fixture::config();
    walking_source["items"]["1"]["interval"] = numeric_fixture::Json::parse(
        R"([{"uid":411,"intervalMs":100,"type":"sequence","outcome":[{"type":"move"}]}])");
    auto walking = numeric_fixture::started(walking_source);
    const auto walk_before = walking->snapshot();
    const auto walked = numeric_fixture::apply(*walking, "simulation.advance", {{"steps", 2}});
    const auto walk_after = walking->snapshot();
    require(walked.at("outcome").at("kind") == "ok" &&
                walk_after.identity_cursor == walk_before.identity_cursor + 2 &&
                walk_after.state.board_population_diagnostics().builds == 1 &&
                walk_after.state.item_count() == walk_before.state.item_count(),
            "Two live Moves must reuse producer membership across coordinate/revision writes");
    auto held_walker = numeric_fixture::started(walking_source);
    static_cast<void>(
        numeric_fixture::apply(*held_walker, "interaction.hold",
                               {{"itemId", 2},
                                {"itemUid", 1},
                                {"location", {{"space", 1}, {"position", {{"x", 0}, {"y", 0}}}}}}));
    static_cast<void>(numeric_fixture::apply(*held_walker, "simulation.advance", {{"steps", 2}}));
    require(held_walker->snapshot().state.board_population_diagnostics().build_attempts == 0,
            "Unavailable Move owner prepared population before its existing guard");
    auto source = numeric_fixture::config();
    source["items"]["1"]["interactions"] = numeric_fixture::Json::parse(
        R"([{"uid":500,"on":"apply","selector":{"type":"item","itemUid":2},
      "dragged":{"type":"sequence","outcome":[{"type":"counter","counterUid":10,"delta":-1}]},
      "receiver":{"type":"sequence","outcome":[{"type":"replace","itemUid":3}]}}])");
    auto engine = numeric_fixture::started(source);
    auto checkpoint = engine->snapshot();
    const auto before = serakki::write_checkpoint(checkpoint, checkpoint.state.config());
    const auto held =
        numeric_fixture::apply(*engine, "interaction.hold",
                               {{"itemId", 2},
                                {"itemUid", 1},
                                {"location", {{"space", 1}, {"position", {{"x", 0}, {"y", 0}}}}}});
    require(held.at("outcome").at("result").at("holdId") == 11,
            "Hold must use common numeric allocator");
    checkpoint = engine->snapshot();
    auto restore_input = numeric_fixture::input(source);
    restore_input["initial"] = {
        {"kind", "restore"},
        {"checkpoint", serakki::write_checkpoint(checkpoint, checkpoint.state.config())}};
    auto restored = serakki::Engine::create(restore_input);
    require(restored->snapshot().state.item(0).hold_id == 11,
            "Resume checkpoint lost optional live hold");
    static_cast<void>(
        numeric_fixture::apply(*engine, "interaction.release", {{"itemId", 2}, {"holdId", 11}}));
    const auto applied = numeric_fixture::apply(
        *engine, "internal.applyReceive",
        {{"sourceItemId", 2}, {"sourceRevision", 3}, {"targetItemId", 4}, {"targetRevision", 5}});
    require(applied.at("outcome").at("kind") == "ok", "Direct numeric Apply/Receive failed");
    checkpoint = engine->snapshot();
    const auto source_handle = checkpoint.state.find_item(2);
    require(
        source_handle &&
            checkpoint.state.counter(checkpoint.state.item(*source_handle), {10})->value.number() ==
                4 &&
            !checkpoint.state.find_item(4) && checkpoint.state.item_count() == 4,
        "Interaction effects did not atomically replace target/change Counter");
    require(before.at("state").at("items")[0].at("revision") == 3, "Retained predecessor changed");
    const auto same = numeric_fixture::apply(*engine, "internal.applyReceive",
                                             {{"sourceItemId", 999},
                                              {"sourceRevision", 1},
                                              {"targetItemId", 999},
                                              {"targetRevision", 1}});
    require(same.at("outcome").at("error").at("domainTag") == "InteractionSameItemError",
            "Same-ID guard must precede lookup and revision checks");
    const auto stale = numeric_fixture::apply(
        *engine, "internal.applyReceive",
        {{"sourceItemId", 2}, {"sourceRevision", 3}, {"targetItemId", 6}, {"targetRevision", 7}});
    require(stale.at("outcome").at("kind") == "error" && stale.at("events").empty(),
            "Rejected reference reused previous event batch");
    for (const auto has_hint : {false, true}) {
        auto gated = source;
        gated["items"]["1"]["conditions"][0]["root"]["min"] = 6;
        gated["items"]["1"]["conditions"][0]["root"]["hasHint"] = has_hint;
        gated["items"]["1"]["interactions"][0]["dragged"]["available"] = 300;
        auto refused_engine = numeric_fixture::started(std::move(gated));
        const auto refused = numeric_fixture::apply(*refused_engine, "internal.applyReceive",
                                                    {{"sourceItemId", 2},
                                                     {"sourceRevision", 3},
                                                     {"targetItemId", 4},
                                                     {"targetRevision", 5}});
        const auto &condition =
            refused.at("outcome").at("error").at("domainData").at("detail").at("condition");
        require(condition == numeric_fixture::Json({{"active", false},
                                                    {"hasHint", has_hint},
                                                    {"conditionUid", 300},
                                                    {"ruleIndex", 0}}),
                "Interaction rejection must retain explicit hint presence and exact witness");
    }
}
