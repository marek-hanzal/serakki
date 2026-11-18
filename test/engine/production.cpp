#include "production/service/production.hpp"
#include "support/wire_fixture.hpp"

#include <algorithm>
#include <array>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace {
    using namespace serakki::test;
    using namespace serakki;

    void require(bool value, const char *message) {
        if (!value)
            throw std::runtime_error(message);
    }

    Fixture authored() {
        return Fixture{
            {"items",
             {{"1",
               {{"ui", "production"},
                {"trigger", "open"},
                {"counters",
                 Fixture::array({{{"uid", 90}, {"initial", 5}, {"min", 0}, {"max", 10}}})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 30}, {"root", {{"type", "time"}, {"min", 100}, {"max", 100}}}},
                      {{"uid", 31}, {"root", {{"type", "counter"}, {"counterUid", 999}}}},
                      {{"uid", 32}, {"root", {{"type", "time"}, {"min", 0}, {"max", 1439}}}},
                      {{"uid", 33},
                       {"root", {{"type", "counter"}, {"counterUid", 90}, {"max", 5}}}}})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"runtimeMs", 1000},
                         {"input",
                          Fixture::array({{{"type", "materials"},
                                           {"query",
                                            {{"selector", {{"type", "group"}, {"groupUid", 20}}},
                                             {"distance", "any"}}},
                                           {"quantity", 2}},
                                          {{"type", "materials"},
                                           {"query",
                                            {{"selector", {{"type", "group"}, {"groupUid", 21}}},
                                             {"distance", "any"}}},
                                           {"quantity", 2}},
                                          {{"type", "materials"},
                                           {"query",
                                            {{"selector", {{"type", "group"}, {"groupUid", 22}}},
                                             {"distance", "any"}}},
                                           {"quantity", 1}},
                                          {{"type", "materials"},
                                           {"query",
                                            {{"selector", {{"type", "group"}, {"groupUid", 22}}},
                                             {"distance", "any"}}},
                                           {"quantity", 1}}})},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 41},
                         {"runtimeMs", 100},
                         {"available", 30},
                         {"runWhile", 31},
                         {"input",
                          Fixture::array(
                              {{{"type", "materials"},
                                {"query", {{"selector", {{"type", "any"}}}, {"distance", "any"}}},
                                {"quantity", 0}}})},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 42},
                         {"runtimeMs", 100},
                         {"available", 30},
                         {"runWhile", 32},
                         {"input",
                          Fixture::array({{{"type", "materials"},
                                           {"query",
                                            {{"selector", {{"type", "group"}, {"groupUid", 20}}},
                                             {"distance", "any"}}},
                                           {"quantity", 1}}})},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 43},
                         {"runtimeMs", 100},
                         {"available", 32},
                         {"runWhile", 30},
                         {"input",
                          Fixture::array({{{"type", "materials"},
                                           {"query",
                                            {{"selector", {{"type", "item"}, {"itemUid", 2}}},
                                             {"distance", "any"}}},
                                           {"quantity", 1}}})},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 44},
                         {"runtimeMs", 100},
                         {"input",
                          Fixture::array(
                              {{{"type", "materials"},
                                {"query", {{"selector", {{"type", "any"}}}, {"distance", "far"}}},
                                {"quantity", 9007199254740991}}})},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 45},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 46},
                         {"runtimeMs", 100},
                         {"available", 30},
                         {"input",
                          Fixture::array(
                              {{{"type", "materials"},
                                {"query", {{"selector", {{"type", "any"}}}, {"distance", "self"}}},
                                {"quantity", 0}}})},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 47},
                         {"runtimeMs", 100},
                         {"available", 33},
                         {"input",
                          Fixture::array({{{"type", "materials"},
                                           {"query",
                                            {{"selector", {{"type", "item"}, {"itemUid", 2}}},
                                             {"distance", "near-close"}}},
                                           {"quantity", 1}}})},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}})}}}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"groups", Fixture::array({20, 21})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 50}, {"root", {{"type", "time"}, {"min", 100}, {"max", 100}}}}})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 60},
                         {"runtimeMs", 500},
                         {"runWhile", 50},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}})}}}}},
              {"3",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"groups", Fixture::array({20})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 61},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}})}}}}},
              {"4",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"groups", Fixture::array({20})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 62},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}})}}}}},
              {"5", {{"ui", "detail"}, {"trigger", "open"}, {"groups", Fixture::array({21, 22})}}},
              {"6", {{"ui", "detail"}, {"trigger", "open"}, {"groups", Fixture::array({21, 22})}}},
              {"7", {{"ui", "detail"}, {"trigger", "open"}, {"groups", Fixture::array({22})}}},
              {"8",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 63},
                         {"runtimeMs", 500},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"}, {"outcome", Fixture::array()}}}}})}}}}}}},
            {"spaces",
             Fixture::array({{{"uid", 100},
                              {"width", 16},
                              {"height", 4},
                              {"atmosphereUid", 200},
                              {"board", Fixture::array()}},
                             {{"uid", 101},
                              {"width", 4},
                              {"height", 4},
                              {"atmosphereUid", 200},
                              {"board", Fixture::array()}},
                             {{"uid", 102},
                              {"width", 4},
                              {"height", 4},
                              {"atmosphereUid", 200},
                              {"board", Fixture::array()}}})},
            {"counters", Fixture::array({{{"uid", 90}}})},
            {"groups", Fixture::array({{{"uid", 20}}, {{"uid", 21}}, {{"uid", 22}}})},
            {"atmospheres",
             Fixture::array({{{"uid", 200}, {"lighting", {{"phases", Fixture::array()}}}},
                             {{"uid", 201}, {"lighting", {{"phases", Fixture::array()}}}}})},
            {"start",
             {{"currentSpaceUid", 100}, {"time", 0}, {"initialSpaceUids", Fixture::array({100})}}}};
    }

    FrameFacts facts(const WorldRead &read, ItemHandle owner) {
        const auto definition = read.item_definition_slot(owner);
        return {read,
                SelfReceipt{read, owner},
                read.item_id(owner),
                read.location(owner),
                read,
                {read.item_definition(owner), definition}};
    }

    StartRefusal refused(Production &production, World &world, ReceiptArena &receipts,
                         ItemHandle owner, DefinitionId recipe) {
        const auto result = production.start(
            world,
            receipts,
            owner,
            world.catalog().recipe_slot(world.read().item_definition_slot(owner), recipe),
            facts(world.read(), owner));
        if (result)
            throw std::runtime_error("Expected Production refusal unexpectedly created paid work");
        return result.error();
    }

    void require_quantity_error(Production &production, World &world, ReceiptArena &receipts,
                                ItemHandle owner, const char *message) {
        bool refused_quantity = false;
        try {
            static_cast<void>(refused(production, world, receipts, owner, 46));
        } catch (const Failure &failure) {
            refused_quantity =
                failure.code() == FailureCode::runtime &&
                std::string_view(failure.what()) == "Material quantity must be positive.";
        }
        require(refused_quantity, message);
    }

    void verify_material_reaches(const WorldRead &read, ItemHandle owner) {
        MaterialAllocator materials(read.catalog());

        struct StockInReach {
            Reach reach;
            std::uint64_t count;
        };

        constexpr std::array<StockInReach, 6> stock{{{Reach::board, 6},
                                                     {Reach::self, 0},
                                                     {Reach::adjacent, 1},
                                                     {Reach::adjacent_or_two, 2},
                                                     {Reach::two, 1},
                                                     {Reach::away, 6}}};
        for (const auto [reach, count] : stock) {
            for (const std::uint64_t quantity : {1U, 7U}) {
                CatalogRecipe recipe;
                recipe.materials.push_back({{Selector{}, reach}, quantity});
                const auto available = materials.inspect(read, owner, recipe).at(0);
                const bool ready = materials.ready(read, owner, recipe);
                materials.admit(recipe);
                const auto shortage = materials.resolve_admitted(read, owner, recipe);
                require(ready == !shortage && ready == (count >= quantity) &&
                            available.ready == ready &&
                            available.available == std::min(count, quantity) &&
                            available.missing == quantity - available.available &&
                            materials.claims().size() == (ready ? quantity : 0),
                        "Board readiness and Detail quantities must agree with payable stock in "
                        "the owner's exact reach, excluding the owner and held materials.");
            }
        }
    }
} // namespace

void run_production_tests() {
    const Catalog catalog{FixtureInput(authored())};
    IdentityIssuer issuer;
    World world(catalog, issuer);
    Conditions conditions(catalog);
    Production production(catalog, conditions);
    ReceiptArena receipts;
    ItemHandle owner, held, remote, child;
    std::array<ItemHandle, 6> stock;
    std::array<Identity, 6> ids;
    Identity home = 0, inventory = 0;
    JobHandle paused, ready, running, descendant;
    {
        UndoScope setup(world.memory());
        home = world.initialize_space(catalog.space_slot(100), 0);
        const auto elsewhere = world.initialize_space(catalog.space_slot(102), 0);
        world.navigate(home);
        owner = world.create_item(catalog.item_slot(1), home, 0, 0);
        for (std::uint32_t index = 0; index < stock.size(); ++index) {
            stock[index] = world.create_item(catalog.item_slot(index + 2), home, index + 1, 0);
            ids[index] = world.read().item_id(stock[index]);
        }
        held = world.create_item(catalog.item_slot(2), home, 1, 1);
        static_cast<void>(world.acquire_hold(held));
        remote = world.create_item(catalog.item_slot(2), elsewhere, 0, 0);
        inventory = world.initialize_space(catalog.space_slot(101), ids[0]);
        child = world.create_item(catalog.item_slot(8), inventory, 0, 0);
        paused = world.create_job(stock[0], catalog.recipe_slot(catalog.item_slot(2), 60));
        ready = world.create_job(stock[1], catalog.recipe_slot(catalog.item_slot(3), 61));
        running = world.create_job(stock[2], catalog.recipe_slot(catalog.item_slot(4), 62));
        descendant = world.create_job(child, catalog.recipe_slot(catalog.item_slot(8), 63));
        world.select_atmosphere(inventory, 201, 1);
        world.navigate(inventory);
        setup.commit();
    }
    const auto owner_id = world.read().item_id(owner);
    const auto owner_definition = catalog.item_slot(1);
    const auto initial_items = world.read().item_count();
    verify_material_reaches(world.read(), owner);
    require(world.read().job_is_conditional(paused) && world.read().job(ready).remaining_ms == 0 &&
                world.read().job(running).remaining_ms == 100,
            "Material proof must include paused, ready and running paid owners");
    {
        UndoScope attempt(world.memory());
        const auto busy = world.create_job(owner, catalog.recipe_slot(owner_definition, 45));
        const auto hold = world.acquire_hold(owner);
        const auto cursor = issuer.cursor();
        const auto revision = world.read().revision(owner);
        bool gate_fault = false;
        try {
            static_cast<void>(refused(production, world, receipts, owner, 41));
        } catch (const Failure &failure) {
            gate_fault = failure.tag() == FailureTag::condition &&
                         wire_failure(failure).at("conditionUid") == 31;
        }
        require(gate_fault, "False Available hid RunWhile admission or yielded to held/busy state");
        require_quantity_error(
            production,
            world,
            receipts,
            owner,
            "Quantity admission yielded to a held/busy owner or false Available");
        require(refused(production, world, receipts, owner, 42).block == StartBlock::held,
                "Held owner refusal must precede paid-work exclusion and false gates");
        require(world.release_hold(owner_id, hold), "Production proof lost its held owner");
        require_quantity_error(production,
                               world,
                               receipts,
                               owner,
                               "Quantity admission yielded to a busy owner after hold release");
        const auto busy_refusal = refused(production, world, receipts, owner, 42);
        require(busy_refusal.block == StartBlock::busy && busy_refusal.job == busy.id,
                "Paid-work exclusion must precede an ordinary false gate");
        require(world.erase_job(busy),
                "Production proof could not clear its provisional busy owner");
        require_quantity_error(production,
                               world,
                               receipts,
                               owner,
                               "Quantity admission yielded to an idle owner's false Available");
        require(refused(production, world, receipts, owner, 42).block == StartBlock::available &&
                    refused(production, world, receipts, owner, 43).block == StartBlock::run_while,
                "Start gate failures lost their independent Available/RunWhile truth");
        const auto shortage = refused(production, world, receipts, owner, 44);
        require(
            shortage.block == StartBlock::shortage && shortage.input_index == 0 &&
                receipts.size() == 0 && issuer.cursor() == cursor &&
                world.read().revision(owner) == revision &&
                world.read().item_count() == initial_items && world.read().job_count() == 4,
            "Huge demand allocated by quantity or an expected refusal changed World/IDs/receipts");
        const auto error = start_error(busy_refusal);
        require(wire_failure(error).at("jobIds")[0] == busy.id &&
                    wire_failure(start_error(shortage)).at("reason") == "input-unavailable",
                "Refusal diagnostics borrowed later scratch or mutable paid membership");
    }
    {
        ReadFence captured(world.memory());
        const auto before = world.read(captured);
        const auto captured_facts = facts(before, owner);
        UndoScope attempt(world.memory());
        const auto delta = CounterNumber::admit(2);
        if (!delta)
            throw std::runtime_error("Pinned Counter delta fixture is invalid");
        require(world.change_counter(owner, catalog.counter_slot(90), *delta),
                "Pinned gate setup failed");
        world.relocate_item(stock[0], {home, 9, 0});
        const auto newborn = world.create_item(catalog.item_slot(2), home, 1, 0);
        const auto newborn_id = world.read().item_id(newborn);
        const auto cursor = issuer.cursor();
        const auto revision = world.read().revision(owner);
        const auto started = production.start(world,
                                              receipts,
                                              owner,
                                              catalog.recipe_slot(owner_definition, 47),
                                              captured_facts);
        require(
            started && issuer.cursor() == cursor + 1 && world.read().revision(owner) == revision &&
                !world.read().find_item(newborn_id) && world.read().find_item(ids[0]) == stock[0] &&
                before.find_item(newborn_id) == std::nullopt,
            "Start gates abandoned captured Self or material payment used the old population");
        require(std::holds_alternative<WorkRecord>(receipts.at(0)) &&
                    std::get<WorkRecord>(receipts.at(0)).event == WorkEvent::admitted,
                "Job admission prefix followed its material destruction receipts");
        attempt.rollback();
        receipts.clear();
    }
    {
        UndoScope attempt(world.memory());
        require(refused(production, world, receipts, owner, 42).block == StartBlock::available &&
                    refused(production, world, receipts, owner, 43).block == StartBlock::run_while,
                "Material-bearing refusals changed their owned gate outcomes");
        const auto cursor = issuer.cursor();
        const auto revision = world.read().revision(owner);
        const auto started = production.start(world,
                                              receipts,
                                              owner,
                                              catalog.recipe_slot(owner_definition, 45),
                                              facts(world.read(), owner));
        require(started && issuer.cursor() == cursor + 1 &&
                    world.read().revision(owner) == revision &&
                    world.read().item_count() == initial_items && world.read().job_count() == 5 &&
                    world.read().current_space() == inventory && receipts.size() == 1 &&
                    std::get<WorkRecord>(receipts.at(0)).event == WorkEvent::admitted,
                "An input-free start paid a previous accepted/refused material cohort");
        for (std::size_t index = 0; index < stock.size(); ++index)
            require(world.read().find_item(ids[index]) == stock[index],
                    "A later input-free start consumed a stale material claim");
        attempt.rollback();
        receipts.clear();
    }
    {
        ReadFence captured(world.memory());
        const auto before = world.read(captured);
        const auto captured_facts = facts(before, owner);
        UndoScope attempt(world.memory());
        const auto recipe = catalog.recipe_slot(owner_definition, 40);
        MaterialAllocator materials(catalog);
        const auto hold = world.acquire_hold(stock[1]);
        const auto partial = materials.inspect(world.read(), owner, catalog.recipe_at(recipe));
        require(!materials.ready(world.read(), owner, catalog.recipe_at(recipe)) &&
                    partial.size() == 4 && partial[0].ready && partial[1].ready &&
                    partial[2].ready && partial[3].available == 0 && partial[3].missing == 1 &&
                    refused(production, world, receipts, owner, 40).input_index == 3,
                "Overlapping inputs must not promise the same last material twice.");
        require(world.release_hold(ids[1], hold) &&
                    materials.ready(world.read(), owner, catalog.recipe_at(recipe)),
                "Releasing the missing material must restore readiness for the same payment.");
        const auto cursor = issuer.cursor();
        const auto revision = world.read().revision(owner);
        const auto started = production.start(world, receipts, owner, recipe, captured_facts);
        require(
            started && issuer.cursor() == cursor + 1 && world.read().revision(owner) == revision &&
                world.read().job_count() == 1 && world.read().item_count() == 3 &&
                !world.read().find_room(inventory) && world.read().current_space() == home &&
                world.read().find_item(world.read().item_id(held)) == held &&
                world.read().find_item(world.read().item_id(remote)) == remote &&
                world.read().has_atmosphere_map() && world.read().first_atmosphere() == no_slot &&
                !world.read().find_job(descendant.id),
            "Complete material payment did not close work/Inventory/environment ownership locally");
        std::vector<Identity> consumed, removed, aborted;
        for (std::size_t index = 0; index < receipts.size(); ++index) {
            const auto &receipt = receipts.at(index);
            if (const auto *value = std::get_if<ConsumptionRecord>(&receipt))
                consumed.push_back(value->source);
            if (const auto *value = std::get_if<RemovalRecord>(&receipt))
                removed.push_back(receipts.capture(value->capture).id);
            if (const auto *value = std::get_if<WorkRecord>(&receipt))
                if (value->event == WorkEvent::owner_removed)
                    aborted.push_back(value->owner);
        }
        const std::vector<Identity> expected{ids[1], ids[2], ids[0], ids[4], ids[5], ids[3]};
        const std::vector<Identity>
            expected_removed{ids[1], ids[2], ids[0], before.item_id(child), ids[4], ids[5], ids[3]};
        const std::vector<Identity> expected_aborted{ids[1], ids[2], ids[0]};
        require(consumed == expected && removed == expected_removed &&
                    aborted == expected_aborted && receipts.size() == 18 &&
                    std::get<WorkRecord>(receipts.at(0)).owner == owner_id &&
                    std::get<WorkRecord>(receipts.at(0)).event == WorkEvent::admitted &&
                    before.item_count() == initial_items && before.find_job(paused.id) == paused,
                "Augmenting reassignment, source preference or terminal receipt order changed");
        attempt.rollback();
        receipts.clear();
    }
    require(world.read().item_count() == initial_items && world.read().job_count() == 4 &&
                world.read().find_item(ids[0]) == stock[0] &&
                world.read().find_job(paused.id) == paused &&
                world.read().find_job(ready.id) == ready &&
                world.read().current_space() == inventory,
            "Material start rollback failed to restore canonical ownership and paid work");
}
