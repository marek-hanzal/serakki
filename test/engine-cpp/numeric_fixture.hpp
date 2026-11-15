#pragma once
#include "game_worker/service/engine.hpp"

namespace numeric_fixture {
using Json = nlohmann::ordered_json;
inline Json config() {
    return Json::parse(R"({
      "items":{
        "1":{"uid":1,"ui":"detail","trigger":"open","groups":[20],
          "counters":[{"uid":10,"initial":5,"min":0,"max":10}],
          "conditions":[{"uid":300,"root":{"type":"counter","counterUid":10,"min":1,"hasHint":true}}],
          "interval":[],"interactions":[]},
        "2":{"uid":2,"ui":"detail","trigger":"open","groups":[],"counters":[],"conditions":[],"interval":[],"interactions":[]},
        "3":{"uid":3,"ui":"detail","trigger":"open","groups":[],"counters":[],"conditions":[],"interval":[],"interactions":[]},
        "4":{"uid":4,"ui":"production","trigger":"open","groups":[],"counters":[],"conditions":[],"interval":[],"interactions":[],
          "production":{"lines":[{"uid":600,"runtimeMs":100,"input":[{"type":"materials","quantity":1,
            "query":{"selector":{"type":"item","itemUid":5},"distance":"any"}}],"outcome":{"type":"sequence","outcome":[]}}]}},
        "5":{"uid":5,"ui":"detail","trigger":"open","groups":[],"counters":[],"conditions":[],"interval":[],"interactions":[]}},
      "spaces":[{"uid":100,"width":5,"height":5,"mask":[],"atmosphereUid":200,"board":[
        {"x":0,"y":0,"itemUid":1},{"x":1,"y":0,"itemUid":2},
        {"x":3,"y":3,"itemUid":4},{"x":3,"y":2,"itemUid":5}]},
        {"uid":101,"width":3,"height":3,"mask":[],"board":[{"x":0,"y":0,"itemUid":5}]},
        {"uid":102,"width":5,"height":5,"mask":[],"board":[]}],
      "counters":[{"uid":10}],"groups":[{"uid":20}],
      "atmospheres":[{"uid":200,"lighting":{"phases":[{"uid":201,"time":0},{"uid":202,"time":720}]}}],
      "start":{"currentSpaceUid":100,"initialSpaceUids":[100,102],"time":900}
    })");
}
inline Json input(Json source = config()) {
    return {{"config", std::move(source)},
            {"preferences", {{"simpleMode", false}, {"cheats", true}}},
            {"initial", {{"kind", "new"}, {"random", Json::array({1, 2, 3, 4})}}}};
}
inline std::unique_ptr<serakki::Engine> started(Json source = config()) {
    auto engine = serakki::Engine::create(input(std::move(source)));
    const auto result = engine->command({{"op", "game.start"}, {"payload", Json::object()}});
    if (result.outcome.at("kind") != "ok")
        throw std::runtime_error("Numeric fixture startup failed.");
    return engine;
}
inline Json apply(serakki::Engine &engine, std::string_view op, Json payload = Json::object()) {
    return serakki::write_applied(engine.command({{"op", op}, {"payload", std::move(payload)}}));
}
} // namespace numeric_fixture
