#include "numeric_fixture.hpp"
#include "outcome/service/prepare_table.hpp"
#include <stdexcept>
namespace {
using namespace serakki;
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}
} // namespace
void run_prepared_program_tests() {
    auto engine = numeric_fixture::started();
    const auto checkpoint = engine->snapshot();
    const auto &state = checkpoint.state;
    const auto &actor = state.item(0);
    auto memory = state.memory();
    ConditionEvaluator evaluator(state.config(), memory);
    const TableContext context{actor.item_uid,   state, actor, actor.location(),
                               actor.location(), state, 0};
    auto program = compile_outcome(
        numeric_fixture::Json::parse(
            R"({"type":"roll","available":300,"roll":[{"chance":0,"outcome":null},{"chance":1,"outcome":[]}]})"),
        memory.get());
    SeededRandom random({1, 2, 3, 4});
    const auto before = random;
    auto table = prepare_table(state, context, program, state.config(), evaluator, random, memory);
    require(!program.prime_board_facts && table.outcomes.empty() && random == before,
            "Header-only gate must not request body priming or expose missed bodies/draws");
    program = compile_outcome(numeric_fixture::Json::parse(R"({"type":"roll-set","sets":[
      {"type":"sequence","weight":1,"outcome":[]},{"type":"sequence","weight":2,"outcome":[]}]})"),
                              memory.get());
    static_cast<void>(
        prepare_table(state, context, program, state.config(), evaluator, random, memory));
    auto expected = before;
    static_cast<void>(expected.next_f64());
    require(random == expected, "Multiple weighted alternatives must consume exactly one float");
    auto source = numeric_fixture::config();
    source["items"]["1"]["conditions"][0]["root"]["min"] = 9;
    auto unavailable = numeric_fixture::started(source);
    const auto other = unavailable->snapshot();
    const auto &subject = other.state.item(0);
    ConditionEvaluator gates(other.state.config(), other.state.memory());
    const TableContext gated{subject.item_uid,   other.state, subject, subject.location(),
                             subject.location(), other.state, 0};
    program = compile_outcome(
        numeric_fixture::Json::parse(
            R"({"type":"roll-set","sets":[{"type":"sequence","weight":1,"available":300,"outcome":[]}]})"),
        memory.get());
    random = before;
    const auto empty_table =
        prepare_table(other.state, gated, program, other.state.config(), gates, random, memory);
    require(program.prime_board_facts && empty_table.outcomes.empty() && random == before,
            "Body gate must request priming without changing empty selection or draws");
    bool rejected = false;
    try {
        static_cast<void>(compile_outcome(
            numeric_fixture::Json::parse(
                R"({"type":"roll-set","sets":[{"type":"sequence","weight":1e308,"outcome":[]},{"type":"sequence","weight":1e308,"outcome":[]}]})"),
            memory.get()));
    } catch (const EngineError &) {
        rejected = true;
    }
    require(rejected, "Maximum weighted sum must be admitted before any draw");
}
