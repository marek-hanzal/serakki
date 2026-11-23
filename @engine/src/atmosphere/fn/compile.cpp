#include "atmosphere/fn/compile.hpp"

#include "atmosphere/schema/definition.hpp"
#include "atmosphere/schema/phase.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "config/config_builder.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <functional>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::atmosphere {

using neon::ConfigBuilder;
using neon::Failure;
using neon::WireErrorCode;
using serakki::uid::Uid;

Definition compile(skb3::value::Value authored, neon::DefIdx index, ConfigBuilder &builder) {
    Definition definition;
    definition.uid = ConfigBuilder::read_uid(authored.at("uid"));
    builder.own_uid(definition.uid);
    definition.index = index;

    const auto lighting = authored.find("lighting");
    if (!lighting) return definition;
    const auto phases = lighting->find("phases");
    if (!phases) return definition;
    if (!phases->is_array()) throw Failure(WireErrorCode::invalid_message, "atmosphere phases must be array.");

    definition.phases.reserve(phases->size());
    for (const auto authored_phase : *phases) {
        const Uid phase_uid = ConfigBuilder::read_uid(authored_phase.at("uid"));
        builder.own_uid(phase_uid);
        const auto time = serakki::clock::admit(authored_phase.at("timeOfDayMs").as_integer());
        if (!time) throw Failure(WireErrorCode::invalid_message, "Atmosphere phase time invalid.");
        definition.phases.push_back({phase_uid, *time});
    }
    std::ranges::stable_sort(definition.phases, {}, [](const Phase &phase) {
        return phase.time.milliseconds;
    });
    return definition;
}

}
