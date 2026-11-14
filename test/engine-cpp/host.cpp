#include "game_worker/service/engine.hpp"

#include <array>
#include <fstream>
#include <stdexcept>

namespace {
using namespace serakki;
using Json = nlohmann::ordered_json;

void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}

// Lower-level codecs do not establish host admission order: malformed messages
// must leave the session usable, and malformed initial descriptors must fail
// before identity replay can turn them into terminal coverage failures.
void malformed_admission_preserves_session() {
    std::ifstream input("test/engine-rust/job-completion.json");
    const auto fixture = Json::parse(input);
    const Json session = {{"preferences", {{"simpleMode", false}, {"cheats", true}}},
                          {"config", fixture.at("config")},
                          {"initial", {{"kind", "restore"}, {"state", fixture.at("state")}}},
                          {"seed", "native-host"},
                          {"identityNamespace", "host"}};
    const std::array descriptors{Json{{"kind", "unknown"}}, Json{{"kind", "restore"}},
                                 Json{{"kind", "new"}, {"unknown", true}}};
    for (const auto &initial : descriptors) {
        auto malformed = session;
        malformed["initial"] = initial;
        bool rejected = false;
        try {
            static_cast<void>(Engine::from_session_json(malformed.dump(), "[\"unused\"]"));
        } catch (const EngineError &error) {
            rejected = error.code() == ErrorCode::invalid_message;
        }
        require(rejected, "Initial descriptor errors must precede identity replay admission");
    }

    auto tape = Json::array();
    for (std::size_t index = 0; index < fixture.at("state").at("items").size(); ++index)
        tape.push_back("host:revision:" + std::to_string(index));
    auto engine = Engine::from_session_json(session.dump(), tape.dump());
    static_cast<void>(engine->take_bootstrap());
    const auto before = engine->checkpoint();
    constexpr std::array malformed{
        R"({"op":"production.start","payload":{"origin":{"kind":"unsupported"},"productionUid":"missing"}})",
        R"({"op":"production.cancelJob","payload":{"origin":{"kind":"unsupported"},"ownerItemId":"owner"}})",
        R"({"op":"item.activate","payload":{"origin":{"kind":"unsupported"},"item":{}}})",
        R"({"op":"cheat.spawnItem","payload":{"origin":{}}})",
        R"({"op":"cheat.removeItem","payload":{"origin":{"kind":"unsupported"}}})",
        R"({"op":"studio.relocateItem","payload":{"location":{}}})",
        R"({"op":"studio.resetSpace","payload":{"spaceUid":"missing"}})",
        R"({"op":"cheat.setWorldTime","payload":{"time":1e400}})"};
    for (const auto source : malformed) {
        const auto result = engine->apply(source);
        require(result.outcome.at("kind") == "error" &&
                    result.outcome.at("error").at("code") == "invalid-message" &&
                    engine->checkpoint() == before,
                "Malformed payloads must reject without mutation or terminal coverage loss");
    }
    require(engine->apply(R"({"op":"game.acknowledgeEntry","payload":{}})").outcome.at("kind") ==
                "ok",
            "Ordinary gameplay must remain usable after malformed messages");

    const auto unsupported =
        engine->apply(R"({"op":"cheat.removeItem","payload":{"origin":{"kind":7},"item":{}}})");
    require(unsupported.outcome.at("error").at("code") == "unsupported-operation",
            "Unsupported removal origin must return the typed terminal error");
    const auto terminal = engine->apply(R"({"op":"game.acknowledgeEntry","payload":{}})");
    require(terminal.outcome.at("error").at("code") == "unsupported-operation",
            "An unsupported operation must still close continuous coverage");
}
} // namespace

void run_host_tests() { malformed_admission_preserves_session(); }
