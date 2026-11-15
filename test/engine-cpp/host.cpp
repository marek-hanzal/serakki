#include "game_persistence/service/write_state.hpp"
#include "numeric_fixture.hpp"
#include <stdexcept>
namespace {
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}
} // namespace
void run_host_tests() {
    auto engine = serakki::Engine::create(numeric_fixture::input());
    const auto empty = engine->snapshot();
    require(empty.sequence == 0 && empty.identity_cursor == 0 && !empty.state.current_space &&
                empty.state.item_count() == 0 && empty.state.spaces.size() == 0,
            "Fresh engine must remain empty/unstarted with cursor zero");
    auto response = numeric_fixture::apply(*engine, "game.start");
    require(response.at("outcome").at("result").is_null() && response.at("identityCursor") == 10 &&
                !response.contains("state"),
            "Command response must carry direct result and no implicit State");
    const auto snapshot = engine->snapshot();
    const auto before = serakki::write_checkpoint(snapshot, snapshot.state.config());
    response = numeric_fixture::apply(*engine, "simulation.advance", {{"steps", 0}});
    require(response.at("sequence") == 1 && response.at("events").empty(),
            "step(0) must clear events without commit");
    response = numeric_fixture::apply(*engine, "simulation.advance", {{"steps", -1}});
    const auto after = engine->snapshot();
    require(response.at("outcome").at("kind") == "error" &&
                serakki::write_checkpoint(after, after.state.config()) == before,
            "Rejected command changed canonical checkpoint");
    bool rejected = false;
    try {
        static_cast<void>(serakki::read_numeric_json("{bad"));
    } catch (const serakki::EngineError &error) {
        rejected = std::string_view(error.what()).find("bad") == std::string_view::npos;
    }
    require(rejected, "Parser diagnostics must be closed and must not echo source bytes");
    auto source = numeric_fixture::config();
    source["start"]["initialSpaceUids"] = numeric_fixture::Json::array({100, 100});
    rejected = false;
    try {
        static_cast<void>(serakki::Engine::create(numeric_fixture::input(source)));
    } catch (const serakki::EngineError &) {
        rejected = true;
    }
    require(rejected, "Repeated authored initial Space must be rejected before startup issuance");
}
