#include "movement/service/movement.hpp"
#include "outcome/service/outcome_executor.hpp"
#include "production/service/production.hpp"
#include "support/wire_fixture.hpp"
#include "wire/service/world_encoding.hpp"
#include "world/service/world_inspector.hpp"

#include <stdexcept>
#include <string_view>
#include <utility>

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
               {{"ui", "detail"},
                {"trigger", "open"},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 5}, {"min", 0}, {"max", 10}}})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array(
                                {{{"type", "counter"}, {"counterUid", 10}, {"delta", 2}},
                                 {{"type", "replace"}, {"itemUid", 2}},
                                 {{"type", "counter-transfer"}, {"counterUid", 10}},
                                 {{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}})}}}},
                        {{"uid", 41},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array({{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}},
                                            {{"type", "item"},
                                             {"subject", "item"},
                                             {"itemUid", 3},
                                             {"quantity", {{"min", 1}, {"max", 3}}},
                                             {"destination",
                                              {{"type", "inventory"},
                                               {"owner", "self"},
                                               {"spaceUid", 101}}}}})}}}},
                        {{"uid", 42},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array(
                                {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}},
                                 {{"type", "counter"}, {"counterUid", 10}, {"delta", 2}}})}}}},
                        {{"uid", 43},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array({{{"type", "item"},
                                             {"subject", "item"},
                                             {"itemUid", 999},
                                             {"quantity", {{"min", 1}, {"max", 1}}},
                                             {"destination",
                                              {{"type", "inventory"},
                                               {"owner", "self"},
                                               {"spaceUid", 101}}}}})}}}},
                        {{"uid", 44},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array({{{"type", "replace"}, {"itemUid", 999}}})}}}},
                        {{"uid", 45},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array(
                                {{{"type", "remove"}},
                                 {{"type", "item"},
                                  {"subject", "item"},
                                  {"itemUid", 2},
                                  {"quantity", {{"min", 1}, {"max", 1}}}},
                                 {{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}})}}}},
                        {{"uid", 46},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array({{{"type", "item"},
                                             {"subject", "item"},
                                             {"itemUid", 3},
                                             {"quantity", {{"min", 2}, {"max", 2}}},
                                             {"placement", "random"}}})}}}},
                        {{"uid", 47},
                         {"runtimeMs", 0},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array({{{"type", "item"},
                                             {"subject", "item"},
                                             {"itemUid", 3},
                                             {"quantity", {{"min", 6}, {"max", 6}}},
                                             {"target",
                                              {{"spaceUid", 100},
                                               {"x", 9007199254740991},
                                               {"y", 9007199254740991}}}}})}}}}})}}}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 100}}})}}},
              {"3", {{"ui", "detail"}, {"trigger", "open"}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 100},
                   {"width", 4},
                   {"height", 4},
                   {"mask", Fixture::array({{{"x", 3}, {"y", 3}}})},
                   {"board", Fixture::array()}},
                  {{"uid", 101}, {"width", 1}, {"height", 1}, {"board", Fixture::array()}}})},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"start",
             {{"currentSpaceUid", 100}, {"time", 0}, {"initialSpaceUids", Fixture::array({100})}}}};
    }

    OutcomeFrame facts(const WorldRead &read, ItemHandle owner) {
        const auto slot = read.item_definition_slot(owner);
        const auto origin = read.location(owner);
        return {{read,
                 SelfReceipt{read, owner},
                 read.item_id(owner),
                 origin,
                 read,
                 {read.item_definition(owner), slot}},
                origin,
                0};
    }

    CounterReceipt actual(const WorldRead &read, ItemHandle owner, CatalogSlot slot) {
        const auto value = read.counter(owner, slot);
        if (!value)
            throw std::runtime_error("Outcome application fixture lost its Counter");
        return *value;
    }

    CatalogSlot program(const Catalog &catalog, DefinitionId recipe) {
        const auto *value = catalog.recipe(catalog.item_slot(1), recipe);
        if (!value)
            throw std::runtime_error("Outcome application fixture lost its recipe");
        return value->outcome;
    }

    void held_mutation_rollback() {
        auto source = authored();
        source["items"]["1"]["interval"] = Fixture::array({{{"uid", 70},
                                                            {"intervalMs", 1000},
                                                            {"type", "sequence"},
                                                            {"outcome", Fixture::array()}}});
        const auto mutations = Fixture::array(
            {{{"type", "remove"}},
             {{"type", "replace"}, {"itemUid", 2}},
             {{"type", "item"}, {"subject", "self"}, {"placement", "drop"}},
             {{"type", "space"}, {"space", {{"type", "inventory"}, {"spaceUid", 101}}}},
             {{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}});
        DefinitionId uid = 60;
        for (const auto &mutation : mutations)
            source["items"]["1"]["production"]["lines"].push_back(
                {{"uid", uid++},
                 {"runtimeMs", 0},
                 {"input", Fixture::array()},
                 {"outcome",
                  {{"type", "sequence"},
                   {"outcome", Fixture::array({{{"type", "time"}, {"time", 123}}, mutation})}}}});
        const Catalog catalog{FixtureInput(source)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Conditions conditions(catalog);
        OutcomePlanner planner(catalog, conditions);
        Production production(catalog, conditions);
        Movement movement(catalog, conditions, planner);
        OutcomeExecutor executor(catalog, planner, production, movement);
        ReceiptArena receipts;
        ItemHandle owner;
        Identity home = 0;
        Identity hold = 0;
        {
            UndoScope setup(world.memory());
            home = world.initialize_space(catalog.space_slot(100), 0);
            owner = world.create_item(catalog.item_slot(1), home, 0, 0);
            world.navigate(home);
            hold = world.acquire_hold(owner);
            setup.commit();
        }
        const auto image = [&] {
            WireBytes bytes;
            BinaryReplyWriter writer(bytes);
            WorldEncoding encoding;
            writer.begin_value();
            encoding.state(writer, world.read());
            return read_fixture(bytes.view());
        };
        const auto before = image();
        const auto id = world.read().item_id(owner);
        const Random::Words seed{1, 2, 3, 4};
        for (DefinitionId recipe = 60; recipe != uid; ++recipe) {
            Random random(seed);
            ReadFence fence(world.memory());
            const auto result = executor.attempt(world,
                                                 receipts,
                                                 program(catalog, recipe),
                                                 facts(world.read(fence), owner),
                                                 random);
            require(!result && std::holds_alternative<HeldOutcome>(result.error().reason) &&
                        std::get<HeldOutcome>(result.error().reason).item == id &&
                        image() == before && world.read().hold(owner) == hold &&
                        receipts.size() == 0 && random.words() == seed,
                    "A selected held mutation must reject its preceding Time write and preserve "
                    "the entire saved world, hold, timers, Counter facts and RNG");
            WorldInspector::inspect(world);
        }
        {
            UndoScope reset(world.memory());
            static_cast<void>(world.reset_space(home, catalog.space_slot(100)));
            require(
                !world.read().find_item(id) && world.read().item_count() == 0 &&
                    !world.release_hold(id, hold),
                "Space lifetime may retire a held identity and its hold without action admission");
            reset.commit();
        }
        WorldInspector::inspect(world);
    }

    void move_allowance_and_rejected_retry() {
        auto source = authored();
        auto moves = Fixture::array();
        for (unsigned index = 0; index < 130; ++index)
            moves.push_back({{"type", "move"}});
        moves.push_back({{"type", "counter"}, {"counterUid", 10}, {"delta", 1}});
        moves.push_back({{"type", "time"}, {"time", 720}});
        auto blocked = moves;
        blocked.push_back({{"type", "item"},
                           {"subject", "item"},
                           {"itemUid", 3},
                           {"quantity", {{"min", 16}, {"max", 16}}}});
        for (const auto &[uid, body] : {std::pair{48U, moves}, std::pair{49U, blocked}})
            source["items"]["1"]["production"]["lines"].push_back(
                {{"uid", uid},
                 {"runtimeMs", 0},
                 {"input", Fixture::array()},
                 {"outcome", {{"type", "sequence"}, {"outcome", body}}}});
        const Catalog catalog{FixtureInput(source)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Conditions conditions(catalog);
        OutcomePlanner planner(catalog, conditions);
        Production production(catalog, conditions);
        Movement movement(catalog, conditions, planner);
        OutcomeExecutor executor(catalog, planner, production, movement);
        ReceiptArena receipts;
        ItemHandle owner;
        {
            UndoScope setup(world.memory());
            const auto home = world.initialize_space(catalog.space_slot(100), 0);
            owner = world.create_item(catalog.item_slot(1), home, 0, 0);
            world.navigate(home);
            setup.commit();
        }
        Random random({1, 2, 3, 4});
        const auto initial = world.read().location(owner);
        const auto counter = catalog.counter_slot(10);
        const auto attempt = [&](DefinitionId uid) {
            ReadFence fence(world.memory());
            return executor.attempt(world,
                                    receipts,
                                    program(catalog, uid),
                                    facts(world.read(fence), owner),
                                    random);
        };
        const auto refused = attempt(49);
        require(
            !refused && std::holds_alternative<FullOutcome>(refused.error().reason) &&
                world.read().location(owner) == initial &&
                actual(world.read(), owner, counter).value.number() == 5 &&
                world.read().time().minutes() == 0 && receipts.size() == 0,
            "A late capacity refusal must roll back the capped Move plan and its non-Move tail");
        for (const double expected : {6.0, 7.0}) {
            require(attempt(48).has_value(), "A capped Move retry unexpectedly blocked");
            std::size_t count = 0;
            for (std::size_t index = 0; index < receipts.size(); ++index)
                count += static_cast<std::size_t>(
                    std::holds_alternative<MovementRecord>(receipts.at(index)));
            require(
                count == 128 && world.read().item_count() == 1 &&
                    actual(world.read(), owner, counter).value.number() == expected &&
                    world.read().time().minutes() == 720,
                "Each invocation must cap all sibling Moves at 128, finish its non-Move tail and "
                "receive a fresh allowance after rejection or earlier accepted work");
            receipts.clear();
        }
    }
} // namespace

// The independent application boundary must prove actual mutation/receipt order,
// rejection with retained entropy/IDs, and logical death under physical reuse.
void run_outcome_application_tests() {
    held_mutation_rollback();
    move_allowance_and_rejected_retry();
    Catalog catalog{FixtureInput(authored())};
    IdentityIssuer issuer;
    World world(catalog, issuer);
    Conditions conditions(catalog);
    OutcomePlanner planner(catalog, conditions);
    Production production(catalog, conditions);
    Movement movement(catalog, conditions, planner);
    OutcomeExecutor executor(catalog, planner, production, movement);
    ReceiptArena receipts;
    Identity home = 0;
    ItemHandle owner;
    {
        UndoScope boot(world.memory());
        home = world.initialize_space(catalog.space_slot(100), 0);
        owner = world.create_item(catalog.item_slot(1), home, 0, 0);
        world.navigate(home);
        boot.commit();
    }
    const auto owner_id = world.read().item_id(owner);
    const auto counter = catalog.counter_slot(10);
    const Random::Words seed{0x12345678U, 0x9abcdef0U, 0x13579bdfU, 0x2468ace1U};
    {
        UndoScope command(world.memory());
        const auto before = issuer.cursor();
        Random random(seed);
        ReadFence fence(world.memory());
        require(executor
                    .attempt(world,
                             receipts,
                             program(catalog, 40),
                             facts(world.read(fence), owner),
                             random)
                    .has_value(),
                "Replacement/transfer application unexpectedly blocked");
        const auto successor = world.read().find_item(before + 2);
        if (!successor)
            throw std::runtime_error("Replacement lost its exact successor");
        const auto transferred = actual(world.read(), *successor, counter);
        require(!world.read().find_item(owner_id) && transferred.value.number() == 7 &&
                    transferred.bounds.maximum == 1000 &&
                    world.read().revision(*successor) == before + 3 &&
                    issuer.cursor() == before + 3 && receipts.size() == 4,
                "Transfer must reuse the post-delta source receipt without a revision, event or "
                "late Self rebound");
        const auto capture = std::get<RemovalRecord>(receipts.at(1)).capture;
        const auto &removed = receipts.capture(capture);
        require(removed.id == owner_id && removed.counters &&
                    removed.counters->front().state.value.number() == 7 &&
                    std::get<CreationRecord>(receipts.at(2)).origin == owner_id &&
                    std::get<RetirementRecord>(receipts.at(3)).successor == before + 2,
                "Removal, replacement creation and lifecycle facts must share the exact terminal "
                "capture boundary");
    }
    receipts.clear();
    {
        UndoScope command(world.memory());
        const auto before = issuer.cursor();
        Random random(seed), expected(seed);
        static_cast<void>(expected.integer(1, 3));
        ReadFence fence(world.memory());
        const auto result = executor.attempt(world,
                                             receipts,
                                             program(catalog, 41),
                                             facts(world.read(fence), owner),
                                             random);
        require(!result && std::holds_alternative<FullOutcome>(result.error().reason) &&
                    actual(world.read(), owner, counter).value.number() == 5 &&
                    world.read().revision(owner) == 3 &&
                    !world.read().find_address(owner_id, 101) && receipts.size() == 0 &&
                    issuer.cursor() == before + 3 && random.words() == expected.words(),
                "A blocked late placement must roll back Counter/Inventory/facts while retaining "
                "quantity and issued prefixes");
    }
    {
        UndoScope command(world.memory());
        const auto before = issuer.cursor();
        Random random(seed);
        require(
            executor
                .attempt(world, receipts, program(catalog, 42), facts(world.read(), owner), random)
                .has_value(),
            "Counter packet unexpectedly blocked");
        require(actual(world.read(), owner, counter).value.number() == 8 &&
                    issuer.cursor() == before + 2 && receipts.size() == 2 &&
                    std::get<CounterRecord>(receipts.at(0)).state.value.number() == 6 &&
                    std::get<CounterRecord>(receipts.at(1)).previous.value.number() == 6,
                "A read-free packet must preserve individual ordered Counter writes and their "
                "exact facts");
    }
    receipts.clear();
    for (const DefinitionId recipe : {43U, 44U}) {
        UndoScope command(world.memory());
        const auto before = issuer.cursor();
        Random random(seed);
        ReadFence fence(world.memory());
        bool rejected = false;
        try {
            require(executor
                        .attempt(world,
                                 receipts,
                                 program(catalog, recipe),
                                 facts(world.read(fence), owner),
                                 random)
                        .has_value(),
                    "A missing Item definition unexpectedly became an Outcome refusal.");
        } catch (const Failure &failure) {
            rejected = failure.tag() == FailureTag::item &&
                       wire_failure(failure).at("itemUid") == 999 &&
                       std::string_view(failure.what()) == (recipe == 43
                                                                ? "Drop Item definition is missing."
                                                                : "Item definition is missing.");
        }
        require(rejected && issuer.cursor() == before + (recipe == 43 ? 2 : 1) &&
                    world.read().find_item(owner_id) == owner &&
                    !world.read().find_address(owner_id, 101) && receipts.size() == 0 &&
                    random.words() == seed,
                "Missing Drop definition follows destination IDs; missing replacement definition "
                "consumes only its birth Item ID");
    }
    {
        UndoScope command(world.memory());
        const auto before = issuer.cursor();
        Random random(seed);
        ReadFence fence(world.memory());
        require(executor
                    .attempt(world,
                             receipts,
                             program(catalog, 45),
                             facts(world.read(fence), owner),
                             random)
                    .has_value(),
                "Death followed by a new spawn unexpectedly blocked");
        const auto newborn = world.read().find_item(before + 1);
        if (!newborn)
            throw std::runtime_error("Late spawn was lost after Self death");
        require(newborn->slot == owner.slot && newborn->generation != owner.generation &&
                    actual(world.read(), *newborn, counter).value.number() == 0 &&
                    receipts.size() == 3,
                "A later Counter leaf must not rebind dead Self to a newborn reusing its physical "
                "slot");
    }
    receipts.clear();
    {
        UndoScope command(world.memory());
        Random random(seed), expected(seed);
        static_cast<void>(expected.integer(0, 15, true));
        static_cast<void>(expected.integer(0, 15, true));
        ReadFence fence(world.memory());
        require(executor
                    .attempt(world,
                             receipts,
                             program(catalog, 46),
                             facts(world.read(fence), owner),
                             random)
                    .has_value(),
                "Random placement unexpectedly blocked");
        require(
            receipts.size() == 2 &&
                std::get<CreationRecord>(receipts.at(0)).location == BoardLocation{home, 0, 2} &&
                std::get<CreationRecord>(receipts.at(1)).location == BoardLocation{home, 1, 0} &&
                random.words() == expected.words(),
            "Random anchors must draw from every enabled cell, including occupied cells, in "
            "authored draw order");
    }
    receipts.clear();
    {
        UndoScope command(world.memory());
        Random random(seed);
        ReadFence fence(world.memory());
        require(executor
                    .attempt(world,
                             receipts,
                             program(catalog, 47),
                             facts(world.read(fence), owner),
                             random)
                    .has_value(),
                "Wide-anchor placement unexpectedly blocked");
        require(receipts.size() == 6 &&
                    std::get<CreationRecord>(receipts.at(5)).location ==
                        BoardLocation{home, 1, 0} &&
                    random.words() == seed,
                "Nearest-cell selection must preserve JS double-rounded Manhattan ties for safe53 "
                "authored anchors");
    }
    receipts.clear();
}
