#include "atmosphere/fn/compile.hpp"

#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "atmosphere/schema/phase.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "config/fn/claim.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "flat-map/fn/edit.hpp"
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
#include <utility>
#include <vector>

namespace serakki::atmosphere {

    namespace value = skb3::value;

    using serakki::config::Builder;
    using serakki::error::WireErrorCode;
    using serakki::uid::Uid;

    namespace {

        Definition read(skb3::value::Value authored, Builder &builder) {
            const auto [uid_value, lighting_value] = value::tuple<2>(authored);
            Definition definition;
            definition.uid = uid::read(uid_value);
            config::claim(builder, definition.uid);

            const auto lighting = value::optional(lighting_value);
            if (!lighting) {
                return definition;
            }
            const auto phases = value::optional(value::tuple<1>(*lighting).front());
            if (!phases) {
                return definition;
            }
            if (!value::is_array(*phases)) {
                throw error::make(WireErrorCode::invalid_message, "atmosphere phases must be array.");
            }

            definition.phases.reserve(value::size(*phases));
            for (const auto authored_phase : *phases) {
                const auto [uid_value, time_value] = value::tuple<2>(authored_phase);
                const Uid phase_uid = uid::read(uid_value);
                config::claim(builder, phase_uid);
                const auto time = serakki::clock::admit(value::integer(time_value));
                if (!time) {
                    throw error::make(WireErrorCode::invalid_message, "Atmosphere phase time invalid.");
                }
                definition.phases.push_back({phase_uid, *time});
            }
            std::ranges::stable_sort(definition.phases, {}, [](const Phase &phase) {
                return phase.time.milliseconds;
            });
            return definition;
        }

    } // namespace

    Catalog compile(skb3::value::Value authored, Builder &builder) {
        if (!value::is_array(authored)) {
            throw error::make(WireErrorCode::invalid_message, "atmospheres must be array.");
        }

        Catalog catalog;
        catalog.entries.reserve(value::size(authored));
        flat_map::reserve(catalog.by_uid, value::size(authored));
        for (const auto entry : authored) {
            const auto index = static_cast<definition::Index>(catalog.entries.size());
            auto definition = read(entry, builder);
            flat_map::insert_or_assign(catalog.by_uid, definition.uid, index);
            catalog.entries.push_back(std::move(definition));
        }
        return catalog;
    }

} // namespace serakki::atmosphere
