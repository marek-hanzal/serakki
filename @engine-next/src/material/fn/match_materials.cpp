#include "material/fn/match_materials.hpp"

#include <algorithm>
#include <deque>
#include <numeric>
#include <tuple>

namespace serakki::inline next {
    namespace {
        bool reaches(config::Distance distance, std::uint32_t d) {
            switch (distance) {
            case config::Distance::any:
                return true;
            case config::Distance::self:
                return d == 0;
            case config::Distance::close:
                return d == 1;
            case config::Distance::near_close:
                return d == 1 || d == 2;
            case config::Distance::near:
                return d == 2;
            case config::Distance::far:
                return d != 0;
            }
            std::unreachable();
        }

    } // namespace

    MaterialMatch match_materials(const WorldRead &read, std::uint32_t owner,
                                  const std::vector<config::Material> &inputs) {
        MaterialMatch match;
        const auto count = static_cast<std::uint32_t>(inputs.size());
        match.assigned.assign(count, 0);
        if (count == 0)
            return match;
        const auto &config = read.config();
        const auto core = read.item_core(owner);
        const auto origin = read.item_cell(owner);
        struct Stock {
            std::uint32_t d, y, x;
            Identity id;
            std::uint32_t row, definition;
        };
        std::vector<Stock> stock;
        std::vector<std::uint32_t> board;
        read.board(core.space, board);
        for (const auto row : board) {
            const auto item = read.item_core(row);
            if (item.id == core.id || read.item_hold(row) != 0)
                continue;
            const auto cell = read.item_cell(row);
            const auto dx = cell.x > origin.x ? cell.x - origin.x : origin.x - cell.x;
            const auto dy = cell.y > origin.y ? cell.y - origin.y : origin.y - cell.y;
            stock.push_back({std::max<std::uint32_t>(dx, dy), cell.y, cell.x, item.id, row, item.definition});
        }
        std::ranges::sort(stock, {}, [](const Stock &entry) { return std::tuple{entry.d, entry.y, entry.x, entry.id}; });
        std::vector<std::vector<std::uint32_t>> candidates(count);
        for (std::uint32_t input = 0; input < count; ++input)
            for (std::uint32_t k = 0; k < stock.size(); ++k)
                if (reaches(inputs[input].query.distance, stock[k].d) &&
                    config.matches(inputs[input].query.selector, stock[k].definition))
                    candidates[input].push_back(k);
        constexpr auto none = ~std::uint32_t{0};
        std::vector<std::uint32_t> owners(stock.size(), none);
        const auto augment = [&](std::uint32_t input) {
            for (const auto k : candidates[input])
                if (owners[k] == none) {
                    owners[k] = input;
                    return true;
                }
            std::vector<std::uint32_t> predecessor(count, none), via(count, none);
            std::vector<bool> visited(count, false);
            std::deque<std::uint32_t> queue{input};
            visited[input] = true;
            while (!queue.empty()) {
                const auto row = queue.front();
                queue.pop_front();
                for (const auto k : candidates[row]) {
                    if (owners[k] == none) {
                        owners[k] = row;
                        for (auto t = row; predecessor[t] != none; t = predecessor[t])
                            owners[via[t]] = predecessor[t];
                        return true;
                    }
                    if (const auto holder = owners[k]; !visited[holder]) {
                        visited[holder] = true;
                        predecessor[holder] = row;
                        via[holder] = k;
                        queue.push_back(holder);
                    }
                }
            }
            return false;
        };
        std::vector<std::uint32_t> order(count);
        std::iota(order.begin(), order.end(), 0u);
        std::ranges::stable_sort(order, {}, [&](std::uint32_t input) { return candidates[input].size(); });
        for (const auto input : order)
            while (match.assigned[input] < inputs[input].quantity && augment(input))
                ++match.assigned[input];
        for (std::uint32_t input = 0; input < count; ++input)
            if (match.assigned[input] < inputs[input].quantity) {
                match.shortage = input;
                return match;
            }
        for (std::uint32_t input = 0; input < count; ++input)
            for (const auto k : candidates[input])
                if (owners[k] == input)
                    match.claims.push_back({input, stock[k].row});
        return match;
    }
} // namespace serakki::inline next
