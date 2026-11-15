#include "game_config/service/read_prepared.hpp"
#include "numeric_fixture.hpp"
#include <array>
#include <new>
#include <stdexcept>
namespace {
using namespace serakki;
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}

// Exercise a failed optional metadata allocation with the existing runtime pool.
// The switch is armed only after Config, canonical storage and evaluator exist.
class RejectingUpstream final : public std::pmr::memory_resource {
  public:
    bool reject = false;

  private:
    void *do_allocate(std::size_t bytes, std::size_t alignment) override {
        if (reject)
            throw std::bad_alloc{};
        return std::pmr::new_delete_resource()->allocate(bytes, alignment);
    }
    void do_deallocate(void *value, std::size_t bytes, std::size_t alignment) override {
        std::pmr::new_delete_resource()->deallocate(value, bytes, alignment);
    }
    bool do_is_equal(const std::pmr::memory_resource &other) const noexcept override {
        return this == &other;
    }
};

// Facts own population/clock, captured Self owns receipt ranges, and context owns
// active geometry/environment. A same-State setup cannot detect swapped roots.
void distinct_condition_roots() {
    auto source = numeric_fixture::config();
    source["spaces"][0]["mask"] = numeric_fixture::Json::array({{{"x", 2}, {"y", 3}}});
    source["spaces"][0]["atmosphereUid"] = 210;
    source["spaces"][2]["mask"] = numeric_fixture::Json::array({{{"x", 3}, {"y", 2}}});
    source["atmospheres"][0]["lighting"]["phases"].push_back({{"uid", 203}, {"time", 1080}});
    source["atmospheres"].push_back(
        {{"uid", 210},
         {"lighting", {{"phases", numeric_fixture::Json::array({{{"uid", 211}, {"time", 0}}})}}}});
    source["items"]["1"]["conditions"] = numeric_fixture::Json::parse(R"([
      {"uid":7000,"root":{"type":"group","uid":7001,"operator":"and","children":[
        {"type":"group","uid":7002,"operator":"or","not":true,"children":[
          {"type":"counter","counterUid":10,"min":2.31,"minInclusive":false},
          {"type":"counter","counterUid":10,"max":2.30}]},
        {"type":"time","min":1320,"max":360},
        {"type":"time","min":1320.2501,"max":1320.2501}]}},
      {"uid":7010,"root":{"type":"group","uid":7011,"operator":"and","children":[
        {"type":"time","min":0,"max":0},
        {"type":"group","uid":7012,"operator":"or","not":true,"children":[
          {"type":"time","min":1320,"max":1321,"hasHint":true},
          {"type":"time","min":0,"max":0,"hasHint":true}]}]}},
      {"uid":7020,"root":{"type":"group","uid":7021,"operator":"and","children":[
        {"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":20},"distance":"close"}},
        {"type":"range","min":1,"max":1,"query":{"selector":{"type":"any"},"distance":"self"}},
        {"type":"range","min":3,"max":3,"query":{"selector":{"type":"group","groupUid":20},"distance":"spaces"}},
        {"type":"pattern","cells":[{"dx":1,"dy":0,"expect":{"type":"group","groupUid":20}},{"dx":1,"dy":1,"expect":"empty"}]},
        {"type":"in-space","spaceUid":102}]}},
      {"uid":7030,"root":{"type":"atmosphere-phase","space":{"type":"origin"},"atmosphereUid":200,"phaseUid":202}},
      {"uid":7040,"root":{"type":"range","min":2,"max":2,"query":{"selector":{"type":"group","groupUid":20},"distance":"any"}}},
      {"uid":7041,"root":{"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":20},"distance":"self"}}},
      {"uid":7042,"root":{"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":20},"distance":"close"}}},
      {"uid":7043,"root":{"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":20},"distance":"near-close"}}},
      {"uid":7044,"root":{"type":"range","min":0,"max":0,"query":{"selector":{"type":"group","groupUid":20},"distance":"near"}}},
      {"uid":7045,"root":{"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":20},"distance":"far"}}},
      {"uid":7046,"root":{"type":"range","min":3,"max":3,"query":{"selector":{"type":"group","groupUid":20},"distance":"spaces"}}},
      {"uid":7050,"root":{"type":"range","min":1,"query":{"selector":{"type":"group","groupUid":20},"distance":"any"}}},
      {"uid":7051,"root":{"type":"range","min":0,"query":{"selector":{"type":"group","groupUid":20},"distance":"any"}}},
      {"uid":7052,"root":{"type":"pattern","cells":[{"dx":1,"dy":0,"expect":{"type":"item","itemUid":1}}]}},
      {"uid":7053,"root":{"type":"range","max":0,"query":{"selector":{"type":"any"},"distance":"close"}}}
    ])");
    auto memory = std::make_shared<RuntimeMemory>();
    auto config = std::make_shared<GameConfig>(source, memory);
    RuntimeState facts(memory, config);
    const auto time = GameTime::from_minutes(1320.2501);
    const auto five = CounterNumber::from_number(5), zero = CounterNumber::from_number(0),
               ten = CounterNumber::from_number(10),
               captured_value = CounterNumber::from_number(2.31);
    if (!time || !five || !zero || !ten || !captured_value)
        throw std::runtime_error("Condition numeric precondition failed");
    facts.time = *time;
    facts.current_space = 1;
    facts.spaces.push_back({1, 0, {100}, {100}});
    facts.spaces.push_back({10, 0, {102}, {102}});
    RuntimeItem actor;
    actor.id = 2;
    actor.revision = 3;
    actor.item_uid = {1};
    actor.space = 1;
    actor.x = 2;
    actor.y = 2;
    actor.flags = RuntimeItem::counters_present;
    const std::array<CounterReceipt, 1> receipts{{{{10}, {*five, *zero, *ten}}}};
    actor.counters = facts.counters.allocate(receipts);
    static_cast<void>(facts.append_item(actor));
    auto peer = actor;
    peer.id = 4;
    peer.revision = 5;
    peer.x = 3;
    peer.hold_id = 8;
    peer.flags = 0;
    peer.counters = {};
    static_cast<void>(facts.append_item(peer));
    auto context = facts;
    auto row = context.spaces.at(0);
    row.active_def = {102};
    context.spaces.set(0, row);
    auto context_peer = context.item(1);
    context_peer.item_uid = {2};
    context_peer.y = 3;
    context.write_item(context.item_handle(1), context_peer);
    auto interior = peer;
    interior.id = 6;
    interior.revision = 7;
    interior.hold_id = 0;
    interior.space = 10;
    static_cast<void>(facts.append_item(interior));
    auto captured = facts;
    auto self = captured.item(0);
    const std::array<CounterReceipt, 1> alternate{{{{10}, {*captured_value, *zero, *ten}}}};
    self.counters = captured.counters.allocate(alternate);
    captured.write_item(captured.item_handle(0), self);
    ConditionEvaluator evaluator(*config, memory);
    const ConditionContext input{facts, {1},     captured,        &captured.item(0),
                                 2,     context, actor.location()};
    const auto scalar = evaluator.evaluate({7000}, input);
    const auto layout = evaluator.evaluate({7020}, input);
    require(
        scalar && scalar->active && layout && layout->active,
        "Captured receipt roots and facts witnesses must remain distinct from context geometry");
    for (const Symbol uid : {Symbol{7040}, Symbol{7041}, Symbol{7042}, Symbol{7043}, Symbol{7044},
                             Symbol{7045}, Symbol{7046}}) {
        const auto range = evaluator.evaluate(uid, input);
        require(range && range->active, "Indexed Range changed an exact distance/count bound");
    }
    require(facts.board_population_diagnostics().builds == 1 &&
                !context.board_population_diagnostics().built &&
                !captured.board_population_diagnostics().built,
            "Condition prepared context/Self population instead of the distinct facts root");
    auto foreign_source = source;
    auto foreign_config = std::make_shared<GameConfig>(foreign_source, memory);
    ConditionEvaluator foreign(*foreign_config, memory);
    const auto mismatched = foreign.evaluate({7040}, input);
    require(mismatched && mismatched->active && facts.board_population_diagnostics().fallbacks == 1,
            "Foreign Config must run the literal old Condition loop");
    auto incomplete = facts;
    RuntimeItem bad;
    bad.id = 100;
    bad.revision = 101;
    bad.item_uid = {99999};
    bad.space = 10;
    static_cast<void>(incomplete.append_item(bad));
    const ConditionContext prefix{incomplete, {1},     captured,        &captured.item(0),
                                  2,          context, actor.location()};
    const auto early = evaluator.evaluate({7050}, prefix);
    require(early && early->active && !incomplete.board_population_diagnostics().built,
            "Optional metadata exposed a later malformed definition before a capped prefix");
    const auto zero_work = incomplete.board_population_diagnostics();
    const auto zero_range = evaluator.evaluate({7051}, prefix);
    require(zero_range && zero_range->active &&
                incomplete.board_population_diagnostics().build_attempts ==
                    zero_work.build_attempts,
            "Zero-demand Range performed population preparation");
    auto retired_prefix = facts;
    auto retired_row = retired_prefix.item(2);
    retired_row.id = 0;
    retired_prefix.write_item(retired_prefix.item_handle(2), retired_row);
    const ConditionContext retired_input{
        retired_prefix, {1}, captured, &captured.item(0), 2, context, actor.location()};
    const auto early_retired = evaluator.evaluate({7050}, retired_input);
    require(early_retired && early_retired->active &&
                !retired_prefix.board_population_diagnostics().built,
            "Incomplete later retired row was admitted eagerly before a valid capped prefix");
    RuntimeState bad_first(memory, config);
    static_cast<void>(bad_first.append_item(bad));
    auto bare_actor = actor;
    bare_actor.flags = 0;
    bare_actor.counters = {};
    static_cast<void>(bad_first.append_item(bare_actor));
    const ConditionContext bad_prefix{bad_first, {1},     captured,        &captured.item(0),
                                      2,         context, actor.location()};
    bool old_error = false;
    try {
        require(!evaluator.evaluate({7050}, bad_prefix),
                "Malformed prefix returned a Condition result instead of throwing");
    } catch (const std::logic_error &) {
        old_error = true;
    }
    require(old_error && !bad_first.board_population_diagnostics().built,
            "Board filtering skipped the original off-Board selector admission error");
    RuntimeState aliases(memory, config);
    static_cast<void>(aliases.append_item(bare_actor));
    auto wrong = peer;
    wrong.item_uid = {2};
    wrong.flags = 0;
    wrong.counters = {};
    static_cast<void>(aliases.append_item(wrong));
    auto matching = wrong;
    matching.item_uid = {1}; // Same external ID and cell; later matching occurrence matters.
    static_cast<void>(aliases.append_item(matching));
    const ConditionContext duplicate_cells{aliases, {1},     captured,        &captured.item(0),
                                           2,       context, actor.location()};
    const auto pattern = evaluator.evaluate({7052}, duplicate_cells);
    const auto upper_bound = evaluator.evaluate({7053}, duplicate_cells);
    require(pattern && pattern->active && upper_bound && !upper_bound->active,
            "Pattern deduplicated a wrong-first alias or Range lost its max+1 cutoff");
    const auto silent = evaluator.evaluate({7010}, input);
    const auto explained = evaluator.evaluate({7010}, input, true);
    require(silent && !silent->active && silent->provenance.rule_set_uid.value == 7011 &&
                silent->provenance.rule_index == 0 && !silent->has_hint && explained &&
                !explained->active && explained->provenance.rule_set_uid.value == 7012 &&
                explained->provenance.rule_index == 0 && explained->has_hint,
            "Nested NOT explanation must select numeric hinted provenance beyond a silent blocker");
    auto invalid = input;
    invalid.origin = BoardLocation{1, {3, 2}};
    const auto masked = evaluator.evaluate({7020}, invalid);
    require(!masked && masked.error().reason == ConditionFailure::invalid_origin,
            "Origin admission must read the context active definition mask");
    context.atmospheres.push_back({1, {200}, {210}, 20, 0});
    context.has_atmosphere_overrides = true;
    const auto midnight = GameTime::from_minutes(0), noon = GameTime::from_minutes(720),
               before_noon = GameTime::from_minutes(719.9999),
               evening = GameTime::from_minutes(1080);
    if (!midnight || !noon || !before_noon || !evening)
        throw std::runtime_error("Clock precondition failed");
    context.time = *midnight;
    facts.time = *noon;
    auto phase = evaluator.evaluate({7030}, input);
    require(phase && phase->active,
            "Atmosphere target must come from context and phase clock from facts");
    facts.time = *before_noon;
    phase = evaluator.evaluate({7030}, input);
    require(phase && !phase->active, "Phase opened before endpoint");
    facts.time = *evening;
    phase = evaluator.evaluate({7030}, input);
    require(phase && !phase->active, "Phase retained excluded next endpoint");
    facts.time = *noon;
    const auto allocations = memory->requests().allocations;
    for (int repeat = 0; repeat < 1000; ++repeat) {
        const auto active = evaluator.evaluate({7030}, input);
        require(active && active->active, "Pinned phase changed");
    }
    require(memory->requests().allocations == allocations,
            "Prepared Condition observation allocated per evaluation");
    RejectingUpstream upstream;
    auto limited_memory = std::make_shared<RuntimeMemory>(&upstream);
    auto limited_config = std::make_shared<GameConfig>(source, limited_memory);
    RuntimeState limited(limited_memory, limited_config);
    limited.spaces.push_back({1, 0, {100}, {100}});
    for (std::uint32_t ordinal = 0; ordinal < 4097; ++ordinal) {
        auto value = bare_actor;
        value.id = 1000 + ordinal;
        value.revision = 10000 + ordinal;
        value.space = 1 + ordinal;
        static_cast<void>(limited.append_item(value));
    }
    ConditionEvaluator limited_evaluator(*limited_config, limited_memory);
    const auto &limited_subject = limited.item(0);
    const ConditionContext allocation_failure{limited,
                                              {1},
                                              limited,
                                              &limited_subject,
                                              limited_subject.id,
                                              limited,
                                              limited_subject.location()};
    // Distinct membership needs 4097 temporary count nodes and a >64KiB range
    // vector, beyond Config's warmed small classes in the pinned native pool.
    upstream.reject = true;
    const auto fallback = limited_evaluator.evaluate({7050}, allocation_failure);
    upstream.reject = false;
    require(fallback && fallback->active && limited.item_count() == 4097 &&
                !limited.board_population_diagnostics().built &&
                limited.board_population_diagnostics().allocation_failures == 1 &&
                limited.board_population_diagnostics().fallbacks == 1,
            "Optional metadata OOM replaced a formerly allocation-free capped query failure");
}
} // namespace
void run_condition_tests() {
    distinct_condition_roots();
    auto source = numeric_fixture::config();
    source["items"]["1"]["conditions"].push_back(numeric_fixture::Json::parse(
        R"({"uid":302,"root":{"uid":303,"type":"group","operator":"and","children":[
      {"type":"range","min":1,"max":1,"query":{"selector":{"type":"item","itemUid":2},"distance":"any"}},
      {"type":"pattern","cells":[{"dx":1,"dy":0,"expect":{"type":"item","itemUid":2}}]},
      {"type":"time","min":800,"max":1000,"hasHint":true}]}})"));
    auto engine = numeric_fixture::started(source);
    auto checkpoint = engine->snapshot();
    const auto &state = checkpoint.state;
    const auto &subject = state.item(0);
    ConditionEvaluator evaluator(state.config(), state.memory());
    const ConditionContext context{state, subject.item_uid,  state, &subject, subject.id,
                                   state, subject.location()};
    auto result = evaluator.evaluate({302}, context, true);
    require(result && result->active,
            "Prepared Range/Pattern/Time must read one local numeric Board");
    result = evaluator.evaluate({300}, context, true);
    require(result && result->active, "Prepared Counter condition must read canonical receipts");
    auto missing = state;
    auto actor = missing.item(0);
    actor.flags = 0;
    actor.counters = {};
    missing.write_item(missing.item_handle(0), actor);
    const ConditionContext no_counter{missing,  actor.item_uid, missing,         &missing.item(0),
                                      actor.id, missing,        actor.location()};
    result = evaluator.evaluate({300}, no_counter, true);
    require(result && !result->active && result->has_hint && result->condition_uid.value == 300,
            "Missing Counter must explain through numeric provenance without retained hint text");
    auto invalid = context;
    invalid.origin = BoardLocation{subject.space, {99, 0}};
    result = evaluator.evaluate({302}, invalid);
    require(!result && result.error().reason == ConditionFailure::invalid_origin,
            "Wide invalid origin escaped geometry admission");
}
