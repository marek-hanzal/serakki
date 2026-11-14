#include "item_apply_receive/service/read_interaction.hpp"

#include "game_config/service/read_prepared.hpp"

#include <algorithm>

namespace serakki {
namespace {
const ItemDefinition &participant(const RuntimeItem &item, const GameConfig &config,
                                  const char *message) {
    const auto *definition = config.item(item.item_uid);
    if (!definition)
        throw EngineError::missing_item(item.id, message, config.symbols().text(item.item_uid));
    return *definition;
}
bool matches(const ItemDefinition &definition, const Selector &selector) {
    switch (selector.kind) {
    case SelectorKind::any:
        return true;
    case SelectorKind::item:
        return definition.uid == selector.uid;
    case SelectorKind::group:
        return std::ranges::find(definition.groups, selector.uid) != definition.groups.end();
    }
    std::unreachable();
}
std::optional<SelectedInteraction> select(const ItemDefinition &owner, const ItemDefinition &other,
                                          InteractionOn on, const GameConfig &config) {
    const auto &rules = read_prepared(owner.interactions, config);
    for (std::size_t index = 0; index < rules.size(); ++index) {
        const auto &rule = rules[index];
        const auto &header = read_prepared(rule.header, config);
        if (header.on == on && matches(other, header.selector))
            return SelectedInteraction{&rule, header, index};
    }
    return std::nullopt;
}
} // namespace

std::optional<SelectedInteraction>
select_interaction(const RuntimeItem &source, const RuntimeItem &target, const GameConfig &config) {
    const auto &source_definition =
        participant(source, config, "Interaction source definition is missing.");
    const auto &target_definition =
        participant(target, config, "Interaction target definition is missing.");
    if (auto selected = select(source_definition, target_definition, InteractionOn::apply, config))
        return selected;
    return select(target_definition, source_definition, InteractionOn::receive, config);
}
} // namespace serakki
