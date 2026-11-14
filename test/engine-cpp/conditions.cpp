#include "condition/service/evaluate_condition.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"

#include <fstream>
#include <stdexcept>
#include <string_view>

namespace {

using namespace serakki;
using Json = nlohmann::ordered_json;

void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}

Json atmosphere_fixture() {
    std::ifstream source{"test/engine-rust/atmosphere-conditions.json"};
    require(source.is_open(), "Shared native Atmosphere fixture must be readable");
    return Json::parse(source);
}

Symbol configured(SymbolTable &symbols, std::string_view uid) {
    const auto value = symbols.find(uid);
    if (!value)
        throw std::logic_error("Synthetic Condition fixture is missing its configured UID");
    return *value;
}

CounterNumber number(double value) { return CounterNumber::from_number(value).value(); }
GameTime clock_time(double value) { return GameTime::from_minutes(value).value(); }

// Minimal test input projection only. Runtime admission remains the host's owner.
RuntimeState state_from(const Json &source, const std::shared_ptr<RuntimeMemory> &memory,
                        const std::shared_ptr<SymbolTable> &symbols) {
    RuntimeState state{memory, symbols};
    const auto identity = [&](std::string_view text) { return IdentityText{text, memory}; };
    state.time = clock_time(source.at("time").get<double>());
    state.current_space = identity(source.at("currentSpace").get_ref<const std::string &>());
    for (const auto &[id, uid] : source.at("spaceUidByInstance").items())
        state.spaces.push_back({identity(id), symbols->intern(uid.get_ref<const std::string &>())});
    for (const auto &value : source.at("items")) {
        RuntimeItem item;
        item.id = identity(value.at("id").get_ref<const std::string &>());
        item.item_uid = symbols->intern(value.at("itemUid").get_ref<const std::string &>());
        item.space = identity(value.at("location").at("space").get_ref<const std::string &>());
        item.x = value.at("location").at("position").at("x").get<std::uint8_t>();
        item.y = value.at("location").at("position").at("y").get<std::uint8_t>();
        if (const auto counters = value.find("counters"); counters != value.end()) {
            item.flags |= RuntimeItem::counters_present;
            item.counters.begin = static_cast<std::uint32_t>(state.counters.size());
            for (const auto &[uid, counter] : counters->items()) {
                CounterState receipt{number(counter.at("value").get<double>()), {}, {}};
                if (const auto min = counter.find("min"); min != counter.end())
                    receipt.min = number(min->get<double>());
                if (const auto max = counter.find("max"); max != counter.end())
                    receipt.max = number(max->get<double>());
                state.counters.push_back({symbols->intern(uid), receipt});
                ++item.counters.count;
            }
        }
        state.item_order.push_back({static_cast<std::uint32_t>(state.item_slots.size()), 0});
        state.item_slots.push_back(item);
    }
    return state;
}

ConditionContext context_for(const RuntimeState &facts, const RuntimeState &subject_state,
                             const RuntimeItem &subject, const RuntimeState &context,
                             Symbol definition) {
    return {facts,
            definition,
            subject_state,
            &subject,
            subject.id,
            context,
            BoardLocation{subject.space, subject.position()}};
}

// A second interpreter can observe the wrong target/clock even while TS/Rust pass.
void raw_atmosphere_contract() {
    const auto fixture = atmosphere_fixture();
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config{fixture.at("config"), symbols, memory};
    auto facts = state_from(fixture.at("state"), memory, symbols);
    auto context = facts;
    const auto observer = symbols->intern("observer");
    const auto condition = symbols->intern("cycle-noon");
    const auto cycle = symbols->intern("cycle");
    const auto dark = symbols->intern("dark");
    EngineProfile profile{memory, ProfileLevel::aggregate, 0};
    ConditionEvaluator evaluator{config, memory, &profile};
    const auto check = [&] {
        return evaluator.evaluate(condition,
                                  context_for(facts, facts, facts.item(0), context, observer));
    };
    require(!check().value().active, "Shared fixture begins in its dark origin atmosphere");
    context.atmospheres.push_back({facts.item(0).space, cycle, dark, 20, 0});
    context.has_atmosphere_overrides = true;
    context.time = clock_time(0);
    require(check().value().active,
            "Target identity must apply immediately while phase uses the pinned facts clock");
    facts.time = clock_time(719.9999);
    require(!check().value().active, "Noon must not begin before its canonical endpoint");
    facts.time = clock_time(720);
    require(check().value().active, "Noon must include its opening endpoint");
    facts.time = clock_time(1080);
    require(!check().value().active, "The next phase must exclude the previous endpoint");
    facts.time = clock_time(0);
    require(!check().value().active, "The last daily phase must wrap across midnight");
    facts.time = clock_time(720);
    const auto allocations = memory->requests().allocations;
    const auto upstream = memory->upstream().allocations;
    for (int repetition = 0; repetition < 1000; ++repetition)
        require(check().value().active, "Repeated target observation changed");
    require(memory->requests().allocations == allocations &&
                memory->upstream().allocations == upstream,
            "Prepared Condition evaluation must perform no resource allocations");
    require(profile.operation(ProfileOperation::condition).calls >= 1000,
            "Native Condition calls must remain visible to optional profiling");
}

// Incorrect admission order or captured-Self ownership can unlock paid gameplay.
void compiled_preflight_and_context() {
    auto fixture = atmosphere_fixture();
    auto source = fixture.at("config");
    source["groups"].push_back({{"uid", "tools"}, {"title", "Tools"}});
    source["items"]["observer"]["groups"] = Json::array({"tools"});
    source["items"]["wall"] = {{"uid", "wall"}};
    source["spaces"][0]["height"] = 5;
    source["spaces"][0]["mask"] = Json::array({{{"x", 2}, {"y", 3}}});
    source["spaces"].push_back({{"uid", "reset"},
                                {"width", 5},
                                {"height", 5},
                                {"mask", Json::array({{{"x", 3}, {"y", 2}}})}});
    source["items"]["observer"]["conditions"] = Json::parse(R"([
      {"uid":"scalar","root":{"type":"group","uid":"all","operator":"and","children":[
        {"type":"group","uid":"neither","operator":"or","not":true,"children":[
          {"type":"counter","counterUid":"marks","min":2.31,"minInclusive":false},
          {"type":"counter","counterUid":"marks","max":2.30}]},
        {"type":"time","min":1320,"max":360},
        {"type":"time","min":1320.2501,"max":1320.2501}]}},
      {"uid":"missing","root":{"type":"group","uid":"inputs","operator":"or","not":true,"children":[
        {"type":"counter","counterUid":"marks","min":1},
        {"type":"counter","counterUid":"marks","min":2,"hint":"Need some marks"}]}},
      {"uid":"blocking","root":{"type":"group","uid":"blockers","operator":"and","children":[
        {"type":"time","min":0,"max":0},
        {"type":"group","uid":"inverted","operator":"or","not":true,"children":[
          {"type":"time","min":1320,"max":1321,"hint":"First blocker"},
          {"type":"time","min":0,"max":0,"hint":"Second blocker"}]}]}},
      {"uid":"absent","root":{"type":"has-counter","counterUid":"marks","not":true}},
      {"uid":"layout","root":{"type":"group","uid":"physical","operator":"and","children":[
        {"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":"tools"},"distance":"close"}},
        {"type":"range","min":1,"max":1,"query":{"selector":{"type":"any"},"distance":"self"}},
        {"type":"range","min":3,"max":3,"query":{"selector":{"type":"group","groupUid":"tools"},"distance":"spaces"}},
        {"type":"pattern","cells":[{"dx":1,"dy":0,"expect":{"type":"group","groupUid":"tools"}},{"dx":1,"dy":1,"expect":"empty"}]},
        {"type":"pattern","not":true,"cells":[{"dx":0,"dy":1,"expect":{"type":"any"}}]},
        {"type":"in-space","spaceUid":"reset"}]}},
      {"uid":"origin-first","root":{"type":"group","uid":"outer","operator":"or","children":[
        {"type":"time","min":0,"max":1439},
        {"type":"range","min":0,"query":{"selector":{"type":"any"},"distance":"spaces"}},
        {"type":"range","min":1,"query":{"selector":{"type":"group","groupUid":"absent"},"distance":"any"}}]}},
      {"uid":"reference-first","root":{"type":"group","uid":"refs","operator":"or","children":[
        {"type":"time","min":0,"max":1439},
        {"type":"range","min":0,"query":{"selector":{"type":"item","itemUid":"absent"},"distance":"any"}}]}},
      {"uid":"unknown-counter","root":{"type":"counter","counterUid":"unknown","min":1}},
      {"uid":"invalid-bound","root":{"type":"counter","counterUid":"marks","min":null}},
      {"uid":"empty","root":{"type":"group","uid":"empty-group","operator":"and","children":[]}},
      {"uid":"remote-blue","root":{"type":"atmosphere-phase","space":{"type":"space","spaceUid":"remote"},"atmosphereUid":"blue"}},
      {"uid":"huge","root":{"type":"range","min":9007199254740991,"query":{"selector":{"type":"any"},"distance":"spaces"}}}
    ])");
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config{std::move(source), symbols, memory};
    auto facts = state_from(fixture.at("state"), memory, symbols);
    const auto observer = symbols->intern("observer");
    const auto marks = symbols->intern("marks");
    facts.time = clock_time(1320.2501);
    auto owner = facts.item(0);
    owner.y = 2;
    facts.item_slots.set(0, owner);
    auto peer = facts.item(1);
    peer.space = owner.space;
    peer.x = 3;
    peer.y = 2;
    peer.hold_id = IdentityText{"held-peer", memory};
    facts.item_slots.set(1, peer);
    auto interior = peer;
    interior.id = IdentityText{"interior", memory};
    interior.space = IdentityText{"inventory", memory};
    facts.item_slots.push_back(interior);
    facts.item_order.push_back({2, 0});
    facts.spaces.push_back({interior.space, symbols->intern("home")});
    auto context = facts;
    context.spaces.set(0, {owner.space, symbols->intern("reset")});
    context.item_order.pop_back();
    auto context_blocker = peer;
    context_blocker.item_uid = symbols->intern("wall");
    context_blocker.y = 3;
    context.item_slots.set(1, context_blocker);
    auto captured = facts;
    captured.counters.push_back({marks, {number(2.31), number(0), number(100)}});
    auto subject = captured.item(0);
    subject.counters = {2, 1};
    captured.item_slots.set(0, subject);
    ConditionEvaluator evaluator{config, memory};
    auto input = context_for(facts, captured, captured.item(0), context, observer);
    const auto check = [&](std::string_view uid, bool explain = false) {
        return evaluator.evaluate(configured(*symbols, uid), input, explain);
    };
    require(check("scalar").value().active,
            "Numeric units, nested NOT and captured version-local Counter receipts must agree");
    const auto blocker = check("blocking", true).value();
    const auto silent = check("blocking").value();
    require(!blocker.active && symbols->text(blocker.hint) == "First blocker" &&
                symbols->text(blocker.provenance.rule_set_uid) == "inverted" &&
                blocker.provenance.rule_index == 0 && !silent.active &&
                symbols->text(silent.provenance.rule_set_uid) == "blockers" &&
                silent.provenance.rule_index == 0 && !silent.hint.present(),
            "Nested NOT explanation must cross silent blockers while boolean evaluation stops");
    require(
        check("layout").value().active,
        "Queries must pin busy/held Self and Inventory witnesses through context geometry reset");
    require(check("remote-blue").value().active,
            "Named global atmosphere must observe its exact initialized instance");
    require(!check("huge").value().active, "Huge counts must stay bounded by actual Items");
    auto no_counter = subject;
    no_counter.flags &= static_cast<std::uint8_t>(~RuntimeItem::counters_present);
    input.subject = &no_counter;
    const auto boolean_missing = check("missing").value();
    const auto explanation = check("missing", true).value();
    require(!boolean_missing.active && boolean_missing.provenance.rule_index == 0 &&
                !boolean_missing.hint.present() && !explanation.active &&
                explanation.provenance.rule_index == 1 &&
                symbols->text(explanation.hint) == "Need some marks",
            "Whole-Condition absence must precede OR/NOT and prefer a later hinted input");
    require(check("absent").value().active, "HasCounter absence must stay an ordinary boolean");
    auto origin_missing = input;
    origin_missing.origin.reset();
    auto error = evaluator.evaluate(configured(*symbols, "origin-first"), origin_missing);
    require(!error && error.error().reason == ConditionFailure::missing_origin &&
                error.error().provenance.rule_index == 1,
            "Earlier live origin admission must precede later static reference errors");
    auto invalid_origin = input;
    invalid_origin.origin = BoardLocation{owner.space, {3, 2}};
    error = evaluator.evaluate(configured(*symbols, "origin-first"), invalid_origin);
    require(!error && error.error().reason == ConditionFailure::invalid_origin,
            "An enabled origin must use the context active definition mask");
    invalid_origin.origin = BoardLocation{IdentityText{"uninitialized", memory}, {3, 2}};
    error = evaluator.evaluate(configured(*symbols, "origin-first"), invalid_origin);
    require(!error && error.error().reason == ConditionFailure::space_not_found &&
                error.error().space.text() == "uninitialized",
            "Missing active geometry must retain the distinct Space-not-found error");
    error = evaluator.evaluate(configured(*symbols, "reference-first"), origin_missing);
    require(!error && error.error().reason == ConditionFailure::item_not_found &&
                symbols->text(error.error().item_uid) == "absent",
            "A Rule's missing selector definition must precede its origin admission");
    error = check("origin-first");
    require(!error && error.error().reason == ConditionFailure::missing_group &&
                error.error().provenance.rule_index == 2,
            "All references must be admitted before boolean short-circuiting");
    error = check("invalid-bound");
    require(!error && error.error().reason == ConditionFailure::invalid_data,
            "Explicit null numeric bounds must remain invalid data");
    error = check("empty");
    require(!error && error.error().reason == ConditionFailure::empty_ruleset &&
                symbols->text(error.error().provenance.rule_set_uid) == "empty-group" &&
                !error.error().provenance.rule_index,
            "An empty group must preserve group provenance without a primitive index");
    auto absent_subject = input;
    absent_subject.subject = nullptr;
    absent_subject.subject_item_id = IdentityText{"missing-subject", memory};
    error = evaluator.evaluate(configured(*symbols, "unknown-counter"), absent_subject);
    require(!error && error.error().reason == ConditionFailure::missing_subject,
            "Missing subject must precede the same Rule's missing Counter definition");
    error = check("unknown-counter");
    require(!error && error.error().reason == ConditionFailure::missing_counter,
            "Counter catalog admission must still follow a resolved subject");
    auto invalid_subject = input;
    invalid_subject.subject_item_id = IdentityText{"wrong-id", memory};
    error = evaluator.evaluate(symbols->intern("missing-condition"), invalid_subject);
    require(!error && error.error().reason == ConditionFailure::invalid_subject,
            "A mismatched captured subject must precede missing Condition lookup");
    input.subject = &captured.item(0);
    const auto allocations = memory->requests().allocations;
    for (int repetition = 0; repetition < 1000; ++repetition) {
        require(check("scalar").value().active && check("layout").value().active,
                "Warmed compiled Conditions changed their observations");
    }
    require(memory->requests().allocations == allocations,
            "Warmed tree and query evaluation must allocate no PMR scratch");
    auto blocked = facts.item(1);
    blocked.id = IdentityText{"late-empty-blocker", memory};
    blocked.item_uid = symbols->intern("wall");
    blocked.y = 3;
    facts.item_slots.push_back(blocked);
    facts.item_order.push_back({3, 0});
    require(!check("layout").value().active,
            "Empty must remain a guard after a prior positive Pattern cell matched");
}

} // namespace

void run_condition_tests() {
    raw_atmosphere_contract();
    compiled_preflight_and_context();
}
