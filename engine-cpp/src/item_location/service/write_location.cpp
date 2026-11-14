#include "item_location/service/write_location.hpp"
#include "game_json/service/json_output.hpp"

namespace serakki {
void append_location(JsonOutput &output, const IdentityText &space, Position position) {
    output.raw("{\"space\":");
    output.string(space.text());
    output.raw(",\"position\":{\"x\":");
    output.unsigned_integer(position.x);
    output.raw(",\"y\":");
    output.unsigned_integer(position.y);
    output.raw("}}");
}
void append_location(JsonOutput &output, const BoardLocation &location) {
    append_location(output, location.space, location.position);
}
nlohmann::ordered_json write_location(const BoardLocation &location) {
    JsonOutput output;
    append_location(output, location);
    return output.captured_dom_from_wire();
}
} // namespace serakki
