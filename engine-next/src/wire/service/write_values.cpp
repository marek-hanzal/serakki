#include "wire/service/write_values.hpp"

namespace serakki::next {
void append_location(JsonBytes &output, BoardLocation location) {
    output.raw("{\"space\":");
    output.integer(location.space);
    output.raw(",\"position\":{\"x\":");
    output.integer(location.x);
    output.raw(",\"y\":");
    output.integer(location.y);
    output.raw("}}");
}
void append_counter(JsonBytes &output, CounterReceipt counter) {
    output.raw("{\"value\":");
    output.number(counter.value.number());
    if (counter.bounds.present & CounterBounds::has_minimum) {
        output.raw(",\"min\":");
        output.number(counter.bounds.minimum / 100.0);
    }
    if (counter.bounds.present & CounterBounds::has_maximum) {
        output.raw(",\"max\":");
        output.number(counter.bounds.maximum / 100.0);
    }
    output.character('}');
}
void append_space(JsonBytes &output, SpaceReceipt space) {
    output.raw("{\"id\":");
    output.integer(space.id);
    output.raw(",\"ownerId\":");
    output.integer(space.owner);
    output.raw(",\"creatingDef\":");
    output.integer(space.creating);
    output.raw(",\"activeDef\":");
    output.integer(space.active);
    output.character('}');
}
void append_job(JsonBytes &output, PaidJob job) {
    output.raw("{\"id\":");
    output.integer(job.id);
    output.raw(",\"ownerItemId\":");
    output.integer(job.owner);
    output.raw(",\"productionUid\":");
    output.integer(job.recipe);
    output.raw(",\"durationMs\":");
    output.integer(job.duration_ms);
    output.raw(",\"remainingMs\":");
    output.integer(job.remaining_ms);
    output.character('}');
}
void append_atmosphere(JsonBytes &output, const AtmosphereReceipt &atmosphere) {
    output.raw("{\"atmosphereUid\":");
    output.integer(atmosphere.target);
    if (atmosphere.transition) {
        output.raw(",\"transition\":{\"fromAtmosphereUid\":");
        output.integer(atmosphere.transition->from);
        output.raw(",\"duration\":");
        output.number(atmosphere.transition->duration);
        output.raw(",\"elapsed\":");
        output.number(atmosphere.transition->elapsed);
        output.character('}');
    }
    output.character('}');
}
} // namespace serakki::next
