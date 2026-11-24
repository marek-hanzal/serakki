#include "counter/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/contains.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/catalog.hpp"
#include "counter/schema/initial.hpp"
#include "counter/schema/value.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "flat-map/fn/edit.hpp"
#include "flat-map/schema/map.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <array>
#include <functional>
#include <optional>
#include <string>
#include <vector>

namespace serakki::counter {

    namespace value = skb3::value;

    namespace {

        [[noreturn]] void invalid(const char *message) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, message);
        }

    } // namespace

    Catalog compile(skb3::value::Value authored, serakki::config::Builder &builder) {
        if (!value::is_array(authored)) {
            invalid("counters must be array.");
        }

        Catalog catalog;
        flat_map::reserve(catalog.by_uid, value::size(authored));
        for (const auto entry : authored) {
            const uid::Uid counter_uid = uid::read(value::tuple<1>(entry).front());
            config::claim(builder, counter_uid);
            const auto index = static_cast<definition::Index>(catalog.by_uid.entry_count);
            flat_map::insert_or_assign(catalog.by_uid, counter_uid, index);
        }
        return catalog;
    }

    std::vector<Initial> compile(skb3::value::Value authored, const Catalog &catalog) {
        if (!value::is_array(authored)) {
            invalid("item.counters must be array.");
        }

        std::vector<Initial> counters;
        for (const auto entry : authored) {
            const auto [uid_value, initial_value, minimum_value, maximum_value] = value::tuple<4>(entry);
            const uid::Uid counter_uid = uid::read(uid_value);
            const definition::Reference counter{counter_uid, find(catalog, counter_uid)};
            if (!definition::found(counter)) {
                invalid("Initial Counter definition is missing.");
            }
            const auto initial = admit(value::integer(initial_value));
            if (!initial) {
                invalid("Invalid initial counter.");
            }

            Bounds bounds{};
            if (const auto minimum = value::optional(minimum_value)) {
                const auto limit = admit(value::integer(*minimum));
                if (!limit) {
                    invalid("Invalid counter min.");
                }
                bounds.minimum = limit->units;
                bounds.mask |= kHasMin;
            }
            if (const auto maximum = value::optional(maximum_value)) {
                const auto limit = admit(value::integer(*maximum));
                if (!limit) {
                    invalid("Invalid counter max.");
                }
                bounds.maximum = limit->units;
                bounds.mask |= kHasMax;
            }
            if (!contains(bounds, *initial)) {
                invalid("Initial Counter value or bounds are invalid.");
            }
            counters.push_back({counter, {*initial, bounds}});
        }
        const auto authored_uid = [](const Initial &entry) {
            return entry.counter.uid;
        };
        std::ranges::sort(counters, {}, authored_uid);
        if (std::ranges::adjacent_find(counters, {}, authored_uid) != counters.end()) {
            invalid("Initial Counter UIDs must be unique within an Item.");
        }
        return counters;
    }

} // namespace serakki::counter
