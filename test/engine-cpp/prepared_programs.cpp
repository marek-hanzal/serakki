#include "game_config/schema/game_config.hpp"
#include "game_config/service/read_prepared.hpp"
#include "outcome/service/prepare_table.hpp"

#include <fstream>
#include <stdexcept>

namespace {

using namespace serakki;
using Json = nlohmann::ordered_json;

void require(bool active, const char *message) {
    if (!active)
        throw std::runtime_error(message);
}

// A compiler that eagerly raises an unselected operand can reject paid output or
// an otherwise valid interaction. Condition-only proofs cannot exercise this boundary.
void defer_authored_operand_failures() {
    std::ifstream input{"test/engine-rust/lifecycle-interaction.json"};
    require(input.is_open(), "Shared interaction fixture must be readable");
    auto source = Json::parse(input).at("config");
    source["items"]["source"]["interval"][0] = Json::parse(R"({
      "uid":"phase","intervalMs":1000,"available":"ready","type":"roll-set","sets":[
        {"type":"sequence","available":"old-time","weight":null,"outcome":[
          {"type":"counter","counterUid":"missing-counter","delta":null}]},
        {"type":"roll","weight":1,"roll":[{"chance":0,"outcome":null}]},
        {"type":"sequence","weight":1,"outcome":[
          {"type":"item","placement":"random","destination":{"type":"inventory",
            "owner":"interaction-target","spaceUid":null},"subject":"item",
            "itemUid":"not-authored","quantity":{"min":1,"max":1}}]},
        {"type":"unsupported","available":"ready","weight":1}
      ]})");
    source["items"]["source"]["interval"].push_back({{"uid", "bad-gate"},
                                                     {"intervalMs", 200},
                                                     {"available", nullptr},
                                                     {"type", "sequence"},
                                                     {"outcome", Json::array()}});
    source["items"]["source"]["interval"].push_back(
        {{"uid", nullptr}, {"intervalMs", 200}, {"type", "sequence"}, {"outcome", Json::array()}});
    source["items"]["source"]["interactions"].push_back(
        {{"uid", "later-malformed"}, {"on", 42}, {"selector", {{"type", "any"}}}});
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config{std::move(source), symbols, memory};
    const auto source_uid = symbols->find("source");
    require(source_uid.has_value(), "Shared source definition must compile");
    if (!source_uid)
        throw std::logic_error("Shared source UID is missing");
    const auto *definition = config.item(*source_uid);
    require(definition != nullptr, "Shared source definition must remain addressable");
    if (!definition)
        throw std::logic_error("Shared source definition is missing");
    const auto &timers = read_prepared(definition->intervals, config);
    require(timers.size() == 3 && read_prepared(timers[0].interval_ms, config) == 1000 &&
                read_prepared(timers[1].interval_ms, config) == 200 &&
                read_prepared(timers[1].uid, config).present() && !timers[1].outcome.available &&
                !timers[2].uid,
            "Creation and Tick need distinct ordered access to UID/period and Available");
    const auto &program = timers[0].outcome;
    const auto blocks = program.block_range(read_prepared(program.alternatives, config));
    require(blocks.size() == 4 && read_prepared(blocks[0].available, config).present() &&
                !blocks[0].weight && !blocks[3].form,
            "Unselected weight/body failures must survive Config construction as deferred data");
    const auto leaves = program.outcome_range(read_prepared(blocks[0].entries, config));
    const auto *counter = std::get_if<CounterOutcome>(&leaves[0].value);
    require(counter != nullptr, "Counter reference and delta must retain their operation type");
    if (!counter)
        throw std::logic_error("Compiled Counter operand is missing");
    const auto missing_counter = read_prepared(counter->counter_uid, config);
    require(!config.has_counter(missing_counter) && !counter->delta,
            "Catalog admission must remain possible before a later invalid delta is read");
    bool rejected = false;
    try {
        (void)read_prepared(counter->delta, config);
    } catch (const EngineError &error) {
        rejected = error.code() == ErrorCode::invalid_runtime;
    }
    require(rejected, "Reading the malformed operand must raise the typed cold failure");
    const auto rolls = program.roll_range(read_prepared(blocks[1].entries, config));
    require(rolls.size() == 1 && read_prepared(rolls[0].chance, config) == 0 && !rolls[0].outcomes,
            "A valid missed chance must remain independent of a malformed leaf collection");
    const auto drop_leaves = program.outcome_range(read_prepared(blocks[2].entries, config));
    const auto *drop = std::get_if<ItemOutcome>(&drop_leaves[0].value);
    require(drop != nullptr, "Drop must retain ordered placement/destination/subject operands");
    if (!drop)
        throw std::logic_error("Compiled Drop is missing");
    const auto &destination = read_prepared(drop->destination, config);
    if (!destination)
        throw std::logic_error("Compiled Inventory destination is missing");
    const auto *inventory = std::get_if<DropInventory>(&*destination);
    require(inventory && inventory->owner == DropInventoryOwner::interaction_target &&
                !inventory->space_uid,
            "Interaction-target admission must precede its invalid Inventory Space operand");
    const auto &interactions = read_prepared(definition->interactions, config);
    require(interactions.size() == 2 && interactions[0].header && !interactions[1].header &&
                interactions[0].dragged.has_value() && interactions[0].receiver.has_value(),
            "An earlier selected rule must not expose the later invalid header or branch body");
    RuntimeState facts{memory, symbols};
    facts.time = GameTime::from_minutes(900).value();
    const auto home_uid = config.start().current_space_uid;
    const auto *home = config.space(home_uid);
    if (!home)
        throw std::logic_error("Shared home definition is missing");
    const IdentityText home_instance{symbols->text(home->global_instance), memory};
    facts.spaces.push_back({home_instance, home_uid});
    RuntimeItem actor;
    actor.id = IdentityText{"prepared-actor", memory};
    actor.item_uid = *source_uid;
    actor.space = home_instance;
    const auto charge = symbols->find("charge");
    if (!charge)
        throw std::logic_error("Shared Counter definition is missing");
    facts.counters.push_back({*charge, {CounterNumber::from_number(4).value(), {}, {}}});
    actor.flags = RuntimeItem::counters_present;
    actor.counters = {0, 1};
    facts.item_slots.push_back(actor);
    facts.item_order.push_back({0, 0});
    ConditionEvaluator conditions{config, memory};
    TableContext context{*source_uid, facts, facts.item(0), actor.location(), actor.location(),
                         facts,       {}};
    auto skipped = compile_outcome(Json::parse(R"({"type":"roll-set","sets":[
      {"type":"sequence","available":"old-time","weight":null,"outcome":[
        {"type":"counter","counterUid":"missing-counter","delta":null}]},
      {"type":"roll","weight":null,"roll":[{"chance":0,"outcome":null}]}
    ]})"),
                                   *symbols, memory.get());
    SeededRandom random{"prepared-proof", memory};
    auto expected_random = random;
    static_cast<void>(expected_random.next_f64());
    const auto table = prepare_table(facts, context, skipped, config, conditions, random, memory);
    require(table.outcomes.empty() && random.next_u64() == expected_random.next_u64(),
            "Unavailable sets and a sole eligible weight must be skipped; missed zero chance draws "
            "once");
    auto rejected_program = compile_outcome(Json::parse(R"({"type":"sequence","outcome":[
      {"type":"counter","counterUid":"missing-counter","delta":null}
    ]})"),
                                            *symbols, memory.get());
    bool counter_precedence = false;
    try {
        static_cast<void>(
            prepare_table(facts, context, rejected_program, config, conditions, random, memory));
    } catch (const EngineError &error) {
        counter_precedence = error.tag() == DomainTag::counter_missing;
    }
    require(counter_precedence,
            "Counter catalog failure must precede the malformed delta during real preparation");
    rejected_program = compile_outcome(Json::parse(R"({"type":"sequence","outcome":[
      {"type":"item","subject":"self","destination":{"type":"inventory",
        "owner":"interaction-target","spaceUid":null}}
    ]})"),
                                       *symbols, memory.get());
    bool target_precedence = false;
    try {
        static_cast<void>(
            prepare_table(facts, context, rejected_program, config, conditions, random, memory));
    } catch (const EngineError &error) {
        target_precedence = error.tag() == DomainTag::outcome_context_missing &&
                            error.data().at("reason") == "missing-interaction-target";
    }
    require(target_precedence, "Missing interaction target must precede its malformed Space UID");
}

} // namespace

void run_prepared_program_tests() { defer_authored_operand_failures(); }
