#include "counter/service/write_counter.hpp"
#include "game_json/service/json_output.hpp"

namespace serakki {
void append_counter(JsonOutput &output, const CounterState &state) {
    output.raw("{\"value\":");
    output.number(state.value.number());
    if (state.min) {
        output.raw(",\"min\":");
        output.number(state.min->number());
    }
    if (state.max) {
        output.raw(",\"max\":");
        output.number(state.max->number());
    }
    output.character('}');
}
} // namespace serakki
