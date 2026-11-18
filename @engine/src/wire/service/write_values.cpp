#include "wire/service/write_values.hpp"

namespace serakki {
    void append_space(BinaryReplyWriter &output, SpaceReceipt space) {
        output.object(4);
        output.text("id");
        output.integer_value(space.id);
        output.text("ownerId");
        output.integer_value(space.owner);
        output.text("creatingDef");
        output.integer_value(space.creating);
        output.text("activeDef");
        output.integer_value(space.active);
    }

    void append_job(BinaryReplyWriter &output, PaidJob job) {
        output.object(5);
        output.text("id");
        output.integer_value(job.id);
        output.text("ownerItemId");
        output.integer_value(job.owner);
        output.text("productionUid");
        output.integer_value(job.recipe);
        output.text("durationMs");
        output.integer_value(job.duration_ms);
        output.text("remainingMs");
        output.integer_value(job.remaining_ms);
    }

    void append_atmosphere(BinaryReplyWriter &output, const AtmosphereReceipt &atmosphere) {
        output.object(atmosphere.transition ? 2 : 1);
        output.text("atmosphereUid");
        output.integer_value(atmosphere.target);
        if (atmosphere.transition) {
            output.text("transition");
            output.object(3);
            output.text("fromAtmosphereUid");
            output.integer_value(atmosphere.transition->from);
            output.text("duration");
            output.number_value(atmosphere.transition->duration);
            output.text("elapsed");
            output.number_value(atmosphere.transition->elapsed);
        }
    }
} // namespace serakki
