#include "config/service/config.hpp"

#include <algorithm>

namespace serakki::inline next {
    std::uint32_t Config::find(const Index &index, Uid uid) noexcept {
        const auto found = index.find(uid);
        return found == index.end() ? absent_slot : found->second;
    }

    std::uint32_t Config::item(Uid uid) const noexcept {
        return find(items_index_, uid);
    }
    std::uint32_t Config::space(Uid uid) const noexcept {
        return find(spaces_index_, uid);
    }
    std::uint32_t Config::atmosphere(Uid uid) const noexcept {
        return find(atmospheres_index_, uid);
    }
    std::uint32_t Config::counter(Uid uid) const noexcept {
        return find(counters_index_, uid);
    }
    std::uint32_t Config::group(Uid uid) const noexcept {
        return find(groups_index_, uid);
    }
    const ConditionProgram *Config::condition(Uid uid) const noexcept {
        const auto slot = find(conditions_index_, uid);
        return slot == absent_slot ? nullptr : &conditions_[slot];
    }
    bool Config::matches(const config::Selector &selector, std::uint32_t item) const {
        return std::visit(
            [&](const auto &entry) {
                using Entry = std::remove_cvref_t<decltype(entry)>;
                if constexpr (std::is_same_v<Entry, config::ItemSelector>)
                    return items_[item].uid == entry.item_uid;
                else if constexpr (std::is_same_v<Entry, config::GroupSelector>)
                    return items_[item].source->groups && std::ranges::contains(*items_[item].source->groups, entry.group_uid);
                else
                    return true;
            },
            selector
        );
    }

    std::span<const std::uint32_t> Config::authored_members(Uid group) const noexcept {
        const auto found = authored_members_.find(group);
        return found == authored_members_.end() ? std::span<const std::uint32_t>{} : found->second;
    }

    bool Config::in_group(std::uint32_t item, std::uint32_t group) const noexcept {
        return std::ranges::binary_search(items_[item].groups, group);
    }
    std::uint32_t Config::playlist(Uid uid) const noexcept {
        return find(playlists_index_, uid);
    }
    std::uint32_t Config::recipe(Uid uid) const noexcept {
        return find(recipes_index_, uid);
    }
} // namespace serakki::inline next
