#include "config/fn/compile.hpp"

#include "atmosphere/fn/compile.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "condition/fn/compile.hpp"
#include "config/schema/builder.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/build.hpp"
#include "contact/schema/index.hpp"
#include "counter/fn/compile.hpp"
#include "counter/schema/catalog.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "group/fn/compile.hpp"
#include "group/schema/catalog.hpp"
#include "interval/fn/compile.hpp"
#include "interval/schema/definitions.hpp"
#include "item/fn/compile.hpp"
#include "item/fn/compile_outcomes.hpp"
#include "item/fn/declare.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "playlist/fn/compile.hpp"
#include "playlist/schema/catalog.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/fn/compile.hpp"
#include "space/fn/declare.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "start/fn/compile.hpp"
#include "start/schema/definition.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <unordered_set>
#include <vector>

namespace serakki::config {

    namespace value = skb3::value;

    Config compile(skb3::value::Value authored) {
        if (!value::is_object(authored)) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, "Config must be an object.");
        }
        Config config;
        Builder builder{config, {}, {}};

        if (const auto counters = value::find(authored, "counters")) {
            config.counters = counter::compile(*counters, builder);
        }
        if (const auto groups = value::find(authored, "groups")) {
            config.groups = group::compile(*groups, builder);
        }
        if (const auto atmospheres = value::find(authored, "atmospheres")) {
            config.atmospheres = atmosphere::compile(*atmospheres, builder);
        }
        if (const auto music = value::find(authored, "music"); music && !value::is_null(*music)) {
            config.playlists = playlist::compile(*music, builder);
        }

        const auto item_values = item::declare(value::at(authored, "items"), config.items, builder);
        const auto space_values = space::declare(value::at(authored, "spaces"), config.spaces, builder);

        config.start = start::compile(value::at(authored, "start"), config.spaces);

        for (definition::Index index = 0; index < config.spaces.entries.size(); ++index) {
            space::compile(space_values[index], config.spaces.entries[index], config.items, config.atmospheres);
        }

        for (definition::Index index = 0; index < config.items.entries.size(); ++index) {
            if (const auto conditions = value::find(item_values[index], "conditions")) {
                condition::compile(*conditions, index, config.conditions, builder);
            }
        }

        /* Rule groups share the project UID pool with the remaining definitions. */
        builder.owned_uids.insert(builder.rule_group_uids.begin(), builder.rule_group_uids.end());

        for (definition::Index index = 0; index < config.items.entries.size(); ++index) {
            item::compile(item_values[index], config.items.entries[index], config.recipes, builder);
        }

        /* Orders can bind once every Recipe has its index. */
        for (definition::Index index = 0; index < config.items.entries.size(); ++index) {
            item::compile_outcomes(
                item_values[index],
                config.items.entries[index],
                config.recipes,
                config.outcomes,
                builder
            );
        }

        for (definition::Index index = 0; index < config.items.entries.size(); ++index) {
            const auto intervals = value::find(item_values[index], "interval");
            if (!intervals) {
                continue;
            }
            config.items.entries[index].intervals = interval::compile(*intervals, index, config.outcomes, builder);
        }

        config.contacts = contact::build(config);
        return config;
    }

} // namespace serakki::config
