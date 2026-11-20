#include "apply/fn/retire.hpp"
#include "apply/fn/space.hpp"
#include "checkpoint/fn/world_image.hpp"
#include "condition/fn/evaluate_condition.hpp"
#include "support/check.hpp"

using namespace serakki::next;
using serakki::next::test::require;

namespace {
    // One Board of Item 10, which counts its neighbours, owns an inventory 6 whose
    // initial Board stacks two Items 11 on one cell.
    config::CoreConfig inventory_config() {
        using namespace config;
        CoreConfig value;
        value.start = {720, 4, {4}};
        Item owner;
        owner.uid = 10;
        owner.artwork = {1, {}};
        owner.conditions.push_back({30, config::ConditionNode{RangeRule{{AnySelector{}, ConditionDistance::any}, 1, {}, false, false}}});
        value.items.entries.emplace_back(10, std::move(owner));
        Item stacked;
        stacked.uid = 11;
        stacked.artwork = {1, {}};
        value.items.entries.emplace_back(11, std::move(stacked));
        value.spaces.push_back({4, 8, 8, {}, {}, 2});
        value.spaces.push_back({6, 4, 4, {}, {{1, 1, 11}, {1, 1, 11}}, 2});
        value.atmospheres.push_back({2, {{{3, 360}}}});
        return value;
    }

    State start() {
        State state;
        state.time = 720;
        state.current_space = 1;
        state.spaces.push_back({1, 0, 4, 4});
        state.items.push_back({2, 3, {}, 10, {1, {2, 2}}, {}, {}});
        return state;
    }

    struct Fixture {
        std::unique_ptr<const Config> config = std::move(*Config::compile(inventory_config()));
        Journal journal;
        World world{journal, *config};
        IdentityIssuer issuer{3};
        Random random{{1, 2, 3, 4}};
        ReceiptLog receipts;
        ApplyContext context{world, journal, issuer, random, receipts};

        Fixture() {
            import_state(world, start());
            journal.commit();
        }
    };

    // A population read that predates the origin's Space counts nothing near it.
    void count_without_origin_space() {
        Fixture fixture;
        const auto mark = fixture.journal.open();
        const Snapshot before(fixture.journal, mark);
        const auto space = initialize_space(fixture.context, 6, 2);
        require(space && space->created, "The inventory Space was not created");
        const auto live = fixture.world.read();
        const auto self = live.item_row(2);
        const auto result = evaluate_condition(
            30, {fixture.world.read(before), live, live, self, 2, Location{space->space, {0, 0}}, 0, false}
        );
        require(result && !result->active, "A range over a Space the population lacks must count nothing");
        fixture.journal.rollback(mark);
    }

    // Retiring an owner retires every Item its inventory holds, even Items an
    // unadmitted initial Board stacked on one cell.
    void stacked_board_retires_whole() {
        Fixture fixture;
        const auto space = initialize_space(fixture.context, 6, 2);
        require(space && space->created, "The inventory Space was not created");
        require(fixture.world.read().item_count() == 3, "The stacked initial Board lost an Item");
        const auto read = fixture.world.read();
        const auto room = read.space_row(space->space);
        const auto upper = read.occupant(room, 1, 1);
        require(upper != no_row && read.item_core(upper).id == 7 && read.occupied_line(room, 1) == 0b10,
                "An unsettled Board must show the last stacked member on its cell");
        fixture.world.relocate_item(upper, room, 2, 2, fixture.issuer.issue());
        const auto lower = fixture.world.read().occupant(room, 1, 1);
        require(lower != no_row && fixture.world.read().item_core(lower).id == 5,
                "A stacked cell must stay occupied while a member remains on it");
        Retired retired;
        retire_tree(fixture.world, fixture.world.read().item_row(2), retired);
        require(retired.items.size() == 3 && fixture.world.read().item_count() == 0 &&
                    fixture.world.read().space_count() == 1,
                "Retiring the owner left part of its inventory behind");
        fixture.journal.abort();
    }
} // namespace

void run_gameplay_tests() {
    count_without_origin_space();
    stacked_board_retires_whole();
}
