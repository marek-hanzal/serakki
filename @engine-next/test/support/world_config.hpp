#pragma once

#include "config/schema/core_config.hpp"

#include <vector>

namespace serakki::inline next::test {
    // Two root Spaces: a Board of Items of definition 16, which carries a Counter
    // and an interval, and an empty Board. Space 4 disables its cell (0, 0).
    inline config::CoreConfig world_config(std::vector<config::BoardCell> board) {
        using namespace config;
        CoreConfig value;
        value.counters = {{5}};
        value.start = {720, 4, {4, 6}};
        Item item;
        item.uid = 16;
        item.artwork = {1, {}};
        item.counters = std::vector<InitialCounter>{{0.0, 10.0, 5, 2.5}};
        item.interval = std::vector<Interval>{IntervalSequence{{}, 50, 700, std::nullopt}};
        value.items.entries.emplace_back(16, std::move(item));
        value.spaces.push_back({4, 8, 8, {{0, 0}}, std::move(board), 2});
        value.spaces.push_back({6, 4, 4, {}, {}, 2});
        value.atmospheres.push_back({2, {{{3, 360}}}});
        value.music = Music{7, {{{7, Playlist{}}}}};
        return value;
    }
} // namespace serakki::inline next::test
