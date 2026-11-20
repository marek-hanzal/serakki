#include "journal/service/journal.hpp"
#include "support/check.hpp"
#include "world/service/world_read.hpp"

#include <algorithm>
#include <array>
#include <map>
#include <optional>
#include <vector>

using namespace serakki::next;
using serakki::next::test::random_stream;
using serakki::next::test::require;

namespace {
    // Three definitions: two in the declared Group 20, two in the undeclared Group 30.
    config::CoreConfig index_config() {
        using namespace config;
        CoreConfig value;
        value.groups = {{20}};
        value.start = {720, 4, {4}};
        const std::array<std::vector<Uid>, 3> groups{{{20}, {20, 30}, {30}}};
        for (std::uint32_t index = 0; index < groups.size(); ++index) {
            Item item;
            item.uid = 100 + index;
            item.artwork = {1, {}};
            item.groups = groups[index];
            value.items.entries.emplace_back(item.uid, std::move(item));
        }
        value.spaces.push_back({4, 8, 8, {{0, 0}}, {}, 2});
        value.spaces.push_back({6, 5, 3, {}, {}, 2});
        value.atmospheres.push_back({2, {{{3, 360}}}});
        return value;
    }

    // The derived Board indexes against a scan of each Board's members: populations on
    // every Board, and the grid with its occupancy rows on every settled one.
    void require_indexes(const World &world, const Config &config) {
        const auto read = world.read();
        const auto definitions = static_cast<std::uint32_t>(config.items().size());
        for (const auto space : read.spaces()) {
            std::uint32_t members = 0;
            std::vector<std::uint32_t> population(definitions), groups(config.group_count());
            std::array<std::uint64_t, 64> occupied{}, held{};
            std::vector<std::array<std::uint64_t, 64>> lines(definitions);
            std::map<std::pair<std::uint32_t, std::uint32_t>, std::uint32_t> cells;
            bool stacked = false;
            for (const auto row : read.members(space)) {
                ++members;
                const auto definition = read.item_core(row).definition;
                ++population[definition];
                for (const auto group : config.items()[definition].groups)
                    ++groups[group];
                const auto cell = read.item_cell(row);
                stacked |= !cells.emplace(std::pair{cell.x, cell.y}, row).second;
                occupied[cell.y] |= std::uint64_t{1} << cell.x;
                lines[definition][cell.y] |= std::uint64_t{1} << cell.x;
                if (read.item_hold(row) != 0)
                    held[cell.y] |= std::uint64_t{1} << cell.x;
            }
            require(read.member_count(space) == members, "A Board's member count drifted");
            for (std::uint32_t definition = 0; definition < definitions; ++definition)
                require(read.member_population(space, definition) == population[definition],
                        "A Board's population by definition drifted");
            for (std::uint32_t group = 0; group < config.group_count(); ++group)
                require(read.member_group_population(space, group) == groups[group],
                        "A Board's population by Group drifted");
            if (!read.settled(space))
                continue;
            require(!stacked, "A settled Board stacked two Items");
            for (std::uint32_t y = 0; y < 64; ++y) {
                require(read.occupied_line(space, y) == occupied[y], "A settled Board's occupancy drifted");
                require(read.held_line(space, y) == held[y], "A settled Board's held row drifted");
                for (std::uint32_t definition = 0; definition < definitions; ++definition)
                    require(read.definition_line(space, definition, y) == lines[definition][y],
                            "A settled Board's definition row drifted");
            }
            for (const auto &[cell, row] : cells)
                require(read.occupant(space, cell.first, cell.second) == row, "A settled Board's grid drifted");
        }
    }

    // Random commands of placements, moves, swaps, holds, retirements, Space
    // retirement and reuse, unsettled stacking and settling, each committed or
    // aborted, keep every derived Board index equal to the scan.
    void reference_model() {
        auto compiled = Config::compile(index_config());
        require(compiled.has_value(), "The index configuration was refused");
        const auto &config = **compiled;
        auto &stream = random_stream();
        for (int script = 0; script < 120; ++script) {
            Journal journal;
            World world(journal, config);
            Identity next = 1;
            const auto pick = [&](const WorldRead::Rows &rows) -> std::uint32_t {
                std::vector<std::uint32_t> all;
                for (const auto row : rows)
                    all.push_back(row);
                return all.empty() ? no_row : all[stream() % all.size()];
            };
            const auto issue = [&] { return next++; };
            const auto geometry = [&](std::uint32_t space) -> const SpaceDefinition & {
                return config.spaces()[config.space(world.read().space(space).active)];
            };
            const auto free_cell = [&](std::uint32_t space, bool stack) -> std::optional<std::pair<std::uint8_t, std::uint8_t>> {
                const auto &shape = geometry(space);
                for (int attempt = 0; attempt < 32; ++attempt) {
                    const auto x = static_cast<std::uint8_t>(stream() % shape.width);
                    const auto y = static_cast<std::uint8_t>(stream() % shape.height);
                    if (shape.enabled_cell(x, y) && (stack || world.read().occupant(space, x, y) == no_row))
                        return std::pair{x, y};
                }
                return std::nullopt;
            };
            for (int command = 0; command < 60; ++command) {
                for (int step = 0; step < 6; ++step) {
                    const auto read = world.read();
                    switch (stream() % 10) {
                    case 0: {
                        const Uid creating = stream() % 2 == 0 ? 4 : 6;
                        world.append_space({issue(), 0, creating, creating});
                        break;
                    }
                    case 1:
                    case 2: {
                        const auto space = pick(read.spaces());
                        if (space == no_row)
                            break;
                        if (const auto cell = free_cell(space, !read.settled(space))) {
                            const auto id = issue(), revision = issue();
                            world.birth(static_cast<std::uint32_t>(stream() % 3), space, cell->first, cell->second, id,
                                        revision);
                        }
                        break;
                    }
                    case 3: {
                        const auto item = pick(read.items());
                        const auto space = pick(read.spaces());
                        if (item == no_row || space == no_row || !read.settled(read.item_core(item).space) ||
                            !read.settled(space))
                            break;
                        if (const auto cell = free_cell(space, false))
                            world.relocate_item(item, space, cell->first, cell->second, issue());
                        break;
                    }
                    case 4: {
                        const auto first = pick(read.items()), second = pick(read.items());
                        if (first != no_row && second != no_row && first != second &&
                            read.item_core(first).space == read.item_core(second).space &&
                            read.settled(read.item_core(first).space))
                        {
                            const auto first_revision = issue(), second_revision = issue();
                            world.swap_items(first, second, first_revision, second_revision);
                        }
                        break;
                    }
                    case 5:
                        if (const auto item = pick(read.items()); item != no_row)
                            world.hold_item(item, stream() % 2 == 0 ? 0 : issue());
                        break;
                    case 6:
                        if (const auto item = pick(read.items()); item != no_row)
                            world.retire_item(item);
                        break;
                    case 7:
                        if (const auto space = pick(read.spaces()); space != no_row)
                            world.unsettle(space);
                        break;
                    case 8: {
                        // A settling Board holds one Item per cell, as admission requires.
                        const auto space = pick(read.spaces());
                        if (space == no_row || read.settled(space))
                            break;
                        std::vector<std::pair<std::uint8_t, std::uint8_t>> cells;
                        for (const auto row : read.members(space))
                            cells.emplace_back(read.item_cell(row).x, read.item_cell(row).y);
                        std::ranges::sort(cells);
                        if (std::ranges::adjacent_find(cells) == cells.end())
                            world.rebuild_grid(space);
                        break;
                    }
                    default: {
                        const auto space = pick(read.spaces());
                        if (space == no_row)
                            break;
                        std::vector<std::uint32_t> members;
                        for (const auto row : read.members(space))
                            members.push_back(row);
                        for (const auto row : members)
                            world.retire_item(row);
                        world.retire_space(space);
                        break;
                    }
                    }
                    require_indexes(world, config);
                }
                if (stream() % 4 == 0)
                    journal.abort();
                else
                    journal.commit();
                require_indexes(world, config);
            }
        }
    }
} // namespace

void run_world_index_tests() {
    reference_model();
}
