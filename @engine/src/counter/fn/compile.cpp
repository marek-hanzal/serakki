#include "counter/fn/compile.hpp"

#include "counter-state/schema/counter_state.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/contains.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/catalog.hpp"
#include "counter/schema/initial.hpp"
#include "counter/schema/value.hpp"
#include "config/config_builder.hpp"
#include "definition/schema/def_ref.hpp"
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
#include <vector>

namespace serakki::counter {

namespace {

[[noreturn]] void invalid(const char *message) {
    throw neon::Failure(neon::WireErrorCode::invalid_message, message);
}

}

Catalog compile(skb3::value::Value authored, neon::ConfigBuilder &builder) {
    if (!authored.is_array()) invalid("counters must be array.");

    Catalog catalog;
    catalog.by_uid.reserve(authored.size());
    for (const auto entry : authored) {
        const uid::Uid counter_uid = neon::ConfigBuilder::read_uid(entry.at("uid"));
        builder.own_uid(counter_uid);
        const auto index = static_cast<neon::DefIdx>(catalog.by_uid.size());
        catalog.by_uid.insert_or_assign(counter_uid, index);
    }
    return catalog;
}

std::vector<Initial> compile(skb3::value::Value authored, const Catalog &catalog) {
    if (!authored.is_array()) invalid("item.counters must be array.");

    std::vector<Initial> counters;
    for (const auto entry : authored) {
        const uid::Uid counter_uid = neon::ConfigBuilder::read_uid(entry.at("uid"));
        const neon::DefRef counter{counter_uid, find(catalog, counter_uid)};
        if (!counter.found()) invalid("Initial Counter definition is missing.");
        const auto initial = admit(entry.at("initial").as_integer());
        if (!initial) invalid("Invalid initial counter.");

        Bounds bounds{};
        if (const auto minimum = entry.find("min")) {
            const auto limit = admit(minimum->as_integer());
            if (!limit) invalid("Invalid counter min.");
            bounds.minimum = limit->units;
            bounds.mask |= kHasMin;
        }
        if (const auto maximum = entry.find("max")) {
            const auto limit = admit(maximum->as_integer());
            if (!limit) invalid("Invalid counter max.");
            bounds.maximum = limit->units;
            bounds.mask |= kHasMax;
        }
        if (!contains(bounds, *initial)) invalid("Initial Counter value or bounds are invalid.");
        counters.push_back({counter, {*initial, bounds}});
    }
    const auto authored_uid = [](const Initial &entry) { return entry.counter.uid; };
    std::ranges::sort(counters, {}, authored_uid);
    if (std::ranges::adjacent_find(counters, {}, authored_uid) != counters.end())
        invalid("Initial Counter UIDs must be unique within an Item.");
    return counters;
}

}
