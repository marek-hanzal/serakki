#include "atmosphere/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "uid/fn/read.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "atmosphere/schema/phase.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "error/failure.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <functional>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace serakki::atmosphere {

using serakki::config::Builder;
using neon::Failure;
using neon::WireErrorCode;
using serakki::uid::Uid;

namespace {

Definition read(skb3::value::Value authored, Builder &builder) {
    Definition definition;
    definition.uid = uid::read(authored.at("uid"));
    config::claim(builder, definition.uid);

    const auto lighting = authored.find("lighting");
    if (!lighting) return definition;
    const auto phases = lighting->find("phases");
    if (!phases) return definition;
    if (!phases->is_array()) throw Failure(WireErrorCode::invalid_message, "atmosphere phases must be array.");

    definition.phases.reserve(phases->size());
    for (const auto authored_phase : *phases) {
        const Uid phase_uid = uid::read(authored_phase.at("uid"));
        config::claim(builder, phase_uid);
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

Catalog compile(skb3::value::Value authored, Builder &builder) {
    if (!authored.is_array()) throw Failure(WireErrorCode::invalid_message, "atmospheres must be array.");

    Catalog catalog;
    catalog.entries.reserve(authored.size());
    catalog.by_uid.reserve(authored.size());
    for (const auto entry : authored) {
        const auto index = static_cast<neon::DefIdx>(catalog.entries.size());
        auto definition = read(entry, builder);
        catalog.by_uid.insert_or_assign(definition.uid, index);
        catalog.entries.push_back(std::move(definition));
    }
    return catalog;
}

}
