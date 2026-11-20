#include "checkpoint/fn/world_image.hpp"
#include "journal/service/journal.hpp"
#include "material/fn/match_materials.hpp"
#include "support/check.hpp"

#include <array>

using namespace serakki::next;
using serakki::next::test::require;

namespace {
    // The reference allocator's worked example: an owner at (0, 0) and six
    // stock Items in a row whose Groups overlap, so the last input only fits by
    // re-routing earlier claims along an augmenting path.
    config::CoreConfig example() {
        using namespace config;
        CoreConfig value;
        value.groups = {{20}, {21}, {22}};
        value.start = {720, 4, {4}};
        Item owner;
        owner.uid = 100;
        owner.artwork = {1, {}};
        ProductionLine line;
        line.uid = 40;
        for (const auto &[group, quantity] : {std::pair{20u, 2u}, {21u, 2u}, {22u, 1u}, {22u, 1u}})
            line.input.push_back({{GroupSelector{group}, Distance::any}, quantity});
        owner.production = Production{{line}};
        value.items.entries.emplace_back(100, std::move(owner));
        const std::array<std::vector<Uid>, 6> groups{{{20, 21}, {20}, {20}, {21, 22}, {21, 22}, {22}}};
        for (std::uint32_t index = 0; index < groups.size(); ++index) {
            Item stock;
            stock.uid = 101 + index;
            stock.artwork = {1, {}};
            stock.groups = groups[index];
            value.items.entries.emplace_back(stock.uid, std::move(stock));
        }
        value.spaces.push_back({4, 8, 1, {}, {}, 2});
        value.atmospheres.push_back({2, {{{3, 360}}}});
        return value;
    }

    State board() {
        State state;
        state.time = 720;
        state.current_space = 1;
        state.spaces.push_back({1, 0, 4, 4});
        for (std::uint32_t x = 0; x < 7; ++x)
            state.items.push_back({2 + x, 100 + x, {}, x == 0 ? 100u : 100u + x, {1, {x, 0}}, {}, {}});
        return state;
    }

    std::vector<Identity> claimed(const WorldRead &read, const MaterialMatch &match) {
        std::vector<Identity> items;
        for (const auto &claim : match.claims)
            items.push_back(read.item_core(claim.item).id);
        return items;
    }

    void worked_example() {
        auto compiled = Config::compile(example());
        require(compiled.has_value(), "The allocator example configuration was refused");
        const auto &config = **compiled;
        Journal journal;
        World world(journal, config);
        import_state(world, board());
        journal.commit();
        const auto read = world.read();
        const auto &inputs = config.recipes()[config.recipe(40)].source->input;
        const auto owner = read.item_row(2);
        const auto match = match_materials(read, owner, inputs);
        require(!match.shortage, "The worked example must allocate every input");
        // Stock s0..s5 are Items 3..8: I0{s1, s2}, I1{s0, s4}, I2{s5}, I3{s3}.
        require(claimed(read, match) == std::vector<Identity>{4, 5, 3, 7, 8, 6},
                "Claims must follow input order, then stock rank, after re-routing");
        world.hold_item(read.item_row(4), 99);
        const auto held = match_materials(world.read(), owner, inputs);
        require(held.shortage == 3u, "A held s1 must leave the last authored input short");
        journal.commit();
    }
} // namespace

void run_material_tests() {
    worked_example();
}
