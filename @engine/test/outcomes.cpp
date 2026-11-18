#include "game_error/error/failure.hpp"
#include "outcome/service/outcome_planner.hpp"
#include "support/wire_fixture.hpp"

#include <stdexcept>
#include <string_view>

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
                 Fixture::array({{{"uid", 10}, {"initial", 5}, {"min", 0}, {"max", 100}}})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 30},
                       {"root", {{"type", "counter"}, {"counterUid", 10}, {"min", 100}}}},
                      {{"uid", 31},
                       {"root", {{"type", "counter"}, {"counterUid", 10}, {"min", 0}}}},
                      {{"uid", 32}, {"root", {{"type", "time"}, {"min", 100}, {"max", 101}}}}}
                 )},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}}
                   )}}},
                {"interval",
                 Fixture::array(
                     {{{"uid", 500}, {"intervalMs", 1000}, {"available", 30}, {"type", "bad-form"}},
                      {{"uid", 501},
                       {"intervalMs", 1000},
                       {"type", "roll-set"},
                       {"sets",
                        Fixture::array(
                            {{{"type", "sequence"},
                              {"weight", 1},
                              {"available", 30},
                              {"outcome", Fixture::array({{{"type", "bad-leaf"}}})}},
                             {{"type", "sequence"},
                              {"weight", 1},
                              {"available", 31},
                              {"outcome",
                               Fixture::array(
                                   {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                               )}}}
                        )}},
                      {{"uid", 502},
                       {"intervalMs", 1000},
                       {"type", "roll"},
                       {"roll",
                        Fixture::array(
                            {{{"chance", 0}, {"outcome", nullptr}},
                             {{"chance", 1},
                              {"outcome",
                               Fixture::array(
                                   {{{"type", "item"},
                                     {"subject", "item"},
                                     {"itemUid", 999},
                                     {"quantity", {{"min", 1}, {"max", 3}}},
                                     {"destination",
                                      {{"type", "inventory"},
                                       {"owner", "self"},
                                       {"spaceUid", 101}}}}}
                               )}},
                             {{"chance", 0.5},
                              {"outcome",
                               Fixture::array(
                                   {{{"type", "counter"}, {"counterUid", 10}, {"delta", 2}}}
                               )}}}
                        )}},
                      {{"uid", 503},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array(
                            {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}},
                             {{"type", "counter"}, {"counterUid", 10}, {"delta", 2}}}
                        )}},
                      {{"uid", 504},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array(
                            {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}},
                             {{"type", "counter"}, {"counterUid", 999}, {"delta", "bad"}}}
                        )}},
                      {{"uid", 505},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array(
                            {{{"type", "order"},
                              {"productionUid", 41},
                              {"target", {{"type", "query"}, {"itemUid", 2}, {"distance", "any"}}}}}
                        )}},
                      {{"uid", 506},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome", Fixture::array({{{"type", "remove"}, {"available", 32}}})}},
                      {{"uid", 507},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array(
                            {{{"type", "counter"},
                              {"available", 32},
                              {"counterUid", 999},
                              {"delta", "bad"}}}
                        )}},
                      {{"uid", 508},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array({{{"type", "move"}, {"target", {{"type", "bad"}}}}})}},
                      {{"uid", 509},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array(
                            {{{"type", "item"},
                              {"subject", "bad"},
                              {"destination",
                               {{"type", "inventory"},
                                {"owner", "interaction-target"},
                                {"spaceUid", 101}}}}}
                        )}},
                      {{"uid", 510},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array(
                            {{{"type", "space"}, {"space", "previous"}},
                             {{"type", "space-reset"}, {"spaceUid", 100}, {"targetSpaceUid", 101}}}
                        )}},
                      {{"uid", 511},
                       {"intervalMs", 1000},
                       {"type", "roll-set"},
                       {"sets",
                        Fixture::array(
                            {{{"type", "sequence"},
                              {"weight", 1},
                              {"available", 31},
                              {"outcome", Fixture::array({{{"type", "time"}, {"time", 0}}})}},
                             {{"type", "sequence"},
                              {"weight", 1},
                              {"available", 31},
                              {"outcome", Fixture::array({{{"type", "time"}, {"time", 1}}})}}}
                        )}},
                      {{"uid", 512},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome",
                        Fixture::array(
                            {{{"type", "order"},
                              {"productionUid", 999},
                              {"target", {{"type", "self"}}}}}
                        )}},
                      {{"uid", 513},
                       {"intervalMs", 1000},
                       {"type", "roll-set"},
                       {"sets",
                        Fixture::array(
                            {{{"type", "sequence"},
                              {"weight", 1},
                              {"outcome", Fixture::array({{{"type", "time"}, {"time", 1}}})}},
                             {{"type", "sequence"},
                              {"weight", 2},
                              {"outcome", Fixture::array({{{"type", "time"}, {"time", 2}}})}},
                             {{"type", "sequence"},
                              {"weight", 1},
                              {"outcome", Fixture::array({{{"type", "time"}, {"time", 3}}})}}}
                        )}},
                      {{"uid", 514},
                       {"intervalMs", 1000},
                       {"type", "roll"},
                       {"roll",
                        Fixture::array(
                            {{{"chance", 0.5},
                              {"outcome",
                               Fixture::array(
                                   {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}},
                                    {{"type", "counter"}, {"counterUid", 10}, {"delta", 2}}}
                               )}}}
                        )}}}
                 )}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 41},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}}
                   )}}}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 100}, {"width", 5}, {"height", 5}, {"board", Fixture::array()}},
                  {{"uid", 101}, {"width", 5}, {"height", 5}, {"board", Fixture::array()}}}
             )},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"start",
             {{"currentSpaceUid", 100}, {"time", 0}, {"initialSpaceUids", Fixture::array({100})}}}};
    }

    CatalogSlot program(const Catalog &catalog, DefinitionId uid) {
        const auto &intervals = catalog.item_at(catalog.item_slot(1)).intervals;
        if (!intervals)
            throw std::runtime_error("Outcome fixture lost its interval programs");
        for (const auto &interval : *intervals)
            if (interval.uid && *interval.uid == uid)
                return interval.outcome;
        throw std::runtime_error("Outcome fixture program is missing");
    }

    Failure rejection(
        OutcomePlanner &planner,
        CatalogSlot selected,
        const OutcomeFrame &frame,
        Random &random
    ) {
        try {
            static_cast<void>(planner.prepare(selected, frame, random));
        } catch (const Failure &failure) {
            return failure;
        }
        throw std::runtime_error("Invalid selected Outcome was prepared");
    }
} // namespace

// This new preparation owner has no inherited proof of selection entropy,
// all-leaf admission, or stable parent plans during nested application.
void run_outcome_tests() {
    Catalog catalog{FixtureInput(authored())};
    IdentityIssuer issuer;
    World world(catalog, issuer);
    Conditions conditions(catalog);
    OutcomePlanner planner(catalog, conditions);
    Identity home = 0, other = 0;
    ItemHandle owner, center, upper_left, upper_right, bottom;
    {
        UndoScope boot(world.memory());
        home = world.initialize_space(catalog.space_slot(100), 0);
        owner = world.create_item(catalog.item_slot(1), home, 0, 0);
        center = world.create_item(catalog.item_slot(2), home, 2, 2);
        upper_right = world.create_item(catalog.item_slot(2), home, 3, 1);
        bottom = world.create_item(catalog.item_slot(2), home, 1, 3);
        upper_left = world.create_item(catalog.item_slot(2), home, 1, 1);
        other = world.initialize_space(catalog.space_slot(101), world.read().item_id(owner));
        static_cast<void>(world.create_item(catalog.item_slot(2), other, 0, 0));
        world.navigate(home);
        world.navigate(other);
        world.settle_history(home);
        boot.commit();
    }
    ReadFence fence(world.memory());
    const auto population = world.read(fence);
    UndoScope changes(world.memory());
    world.navigate(home);
    world.settle_history(other);
    const CatalogReference author{1, catalog.item_slot(1)};
    const auto owner_id = population.item_id(owner);
    const OutcomeFrame frame{{population,
                              SelfReceipt{population, owner},
                              owner_id,
                              BoardLocation{home, 2, 2},
                              world.read(),
                              author},
                             {home, 0, 0},
                             0};
    const OutcomeFrame absent{{population, {}, 0, BoardLocation{home, 2, 2}, world.read(), author},
                              {home, 0, 0},
                              0};
    const Random::Words seed{0x12345678U, 0x9abcdef0U, 0x13579bdfU, 0x2468ace1U};
    Random random(seed);
    {
        auto plan = planner.prepare(program(catalog, 500), frame, random);
        require(
            plan.effects().empty() && !plan.needs_observation() && random.words() == seed,
            "A false header gate must hide malformed form/body and consume no selection draw"
        );
    }
    {
        auto plan = planner.prepare(program(catalog, 501), frame, random);
        require(
            plan.effects().size() == 1 &&
                std::holds_alternative<SelectedCounter>(plan.effects()[0]) &&
                random.words() == seed,
            "One eligible weighted group must skip false group bodies and consume no draw"
        );
    }
    {
        const auto cursor = issuer.cursor();
        auto plan = planner.prepare(program(catalog, 502), frame, random);
        Random expected(seed);
        const auto quantity = expected.integer(1, 3);
        const bool following_chance = expected.unit() < 0.5;
        const auto &spawn = std::get<SelectedSpawn>(plan.effects().front());
        require(
            quantity == 2 && following_chance && plan.effects().size() == 2 &&
                spawn.quantity == 2 && !spawn.item.found() && spawn.destination &&
                spawn.destination->owner == owner_id && random.words() == expected.words() &&
                issuer.cursor() == cursor,
            "Selected quantity must draw before the next chance while missing Item definition "
            "and Inventory creation stay deferred"
        );
    }
    random = Random(seed);
    {
        auto plan = planner.prepare(program(catalog, 511), frame, random);
        Random expected(seed);
        static_cast<void>(expected.unit());
        require(
            plan.effects().size() == 1 &&
                std::get<SelectedClock>(plan.effects()[0]).time.minutes() == 1 &&
                random.words() == expected.words(),
            "Two eligible weighted groups must consume exactly one draw and select the "
            "authored ticket interval"
        );
    }
    {
        auto parent = planner.prepare(program(catalog, 503), frame, random);
        const auto packet = parent.counter_packet();
        if (!packet)
            throw std::runtime_error("Pure Counter fixture lost its packet");
        require(
            !parent.needs_observation() && packet->owner == owner_id &&
                packet->changes.size() == 2 && packet->changes[0].delta.number() == 1 &&
                packet->changes[1].delta.number() == 2,
            "A fully admitted Counter packet must retain ordered leaves without retaining a "
            "read fence"
        );
        {
            auto nested = planner.prepare(program(catalog, 501), frame, random);
            require(
                nested.effects().size() == 1 && packet->changes[1].delta.number() == 2,
                "Nested selected effects must not overwrite an active parent packet"
            );
        }
        require(
            packet->changes[0].delta.number() == 1,
            "Child release must preserve its active parent selection"
        );
    }
    {
        Random middle({1, 2, 3, 4});
        for (unsigned index = 0; index < 4; ++index)
            static_cast<void>(middle.word());
        auto expected = middle;
        const auto ticket = expected.unit();
        auto plan = planner.prepare(program(catalog, 513), frame, middle);
        require(
            ticket > 0.25 && ticket < 0.75 && plan.effects().size() == 1 &&
                std::get<SelectedClock>(plan.effects()[0]).time.minutes() == 2 &&
                middle.words() == expected.words(),
            "An unequal three-set roll must select the middle cumulative interval with one "
            "shared-stream draw"
        );
    }
    for (const unsigned skipped : {4U, 7U}) {
        Random grouped({1, 2, 3, 4});
        for (unsigned index = 0; index < skipped; ++index)
            static_cast<void>(grouped.word());
        auto expected = grouped;
        const bool passed = expected.unit() < 0.5;
        auto plan = planner.prepare(program(catalog, 514), frame, grouped);
        require(
            passed == (skipped == 4) && plan.effects().size() == (passed ? 2U : 0U) &&
                grouped.words() == expected.words(),
            "One roll must share its single chance draw across all sibling leaves"
        );
        if (passed)
            require(
                std::get<SelectedCounter>(plan.effects()[0]).change.delta.number() == 1 &&
                    std::get<SelectedCounter>(plan.effects()[1]).change.delta.number() == 2,
                "A passed grouped roll must preserve both leaves in authored order"
            );
    }
    auto error = rejection(planner, program(catalog, 504), frame, random);
    require(
        error.tag() == FailureTag::counter && wire_reference(wire_failure(error), FailureField::counter_uid) == 999 &&
            std::string_view(error.what()) == "Counter is missing from the project catalog.",
        "Every packet leaf must admit Self/catalog before delta and before any application"
    );

    {
        auto plan = planner.prepare(program(catalog, 505), frame, random);
        const auto &order = std::get<SelectedOrder>(plan.effects()[0]);
        const auto candidates = plan.candidates(order.candidates);
        require(
            candidates.size() == 4 && candidates[0].handle == center &&
                candidates[1].handle == upper_left && candidates[2].handle == upper_right &&
                candidates[3].handle == bottom,
            "Order must capture only its pinned Board candidates in Chebyshev/y/x/identity order"
        );
        world.relocate_item(center, {home, 4, 4});
        static_cast<void>(world.create_item(catalog.item_slot(2), home, 2, 2));
        {
            auto nested = planner.prepare(program(catalog, 503), frame, random);
            require(
                nested.counter_packet().has_value() &&
                    candidates[0].id == population.item_id(center) &&
                    candidates[0].origin == BoardLocation{home, 2, 2} &&
                    plan.candidates(order.candidates).size() == 4,
                "Later movement/birth and nested preparation must not substitute or relocate "
                "captured Order candidates"
            );
        }
    }
    {
        const auto global = world.initialize_space(catalog.space_slot(101), 0);
        auto plan = planner.prepare(program(catalog, 510), frame, random);
        require(
            std::get<SelectedNavigation>(plan.effects()[0]).space == home &&
                std::get<SelectedReset>(plan.effects()[1]).space == global,
            "Previous must retain its pinned history and named reset must capture the global "
            "instance from the plan's pre-effect context"
        );
    }
    error = rejection(planner, program(catalog, 506), absent, random);
    require(
        error.tag() == FailureTag::context &&
            wire_reference(wire_failure(error), FailureField::reason) == "missing-self",
        "Remove Self namespace admission must precede a false leaf gate"
    );
    {
        auto skipped = planner.prepare(program(catalog, 507), absent, random);
        require(
            skipped.effects().empty(),
            "A false Counter gate must hide missing Self/catalog/delta"
        );
    }
    const OutcomeFrame interaction{absent.reads, absent.placement_origin, owner_id};
    error = rejection(planner, program(catalog, 508), interaction, random);
    require(
        !error.tag() &&
            std::string_view(error.what()) == "Move is unavailable in Apply/Receive branches.",
        "Apply/Receive Move prohibition must precede Self and target operand admission"
    );
    error = rejection(planner, program(catalog, 509), frame, random);
    require(
        error.tag() == FailureTag::context &&
            wire_reference(wire_failure(error), FailureField::reason) == "missing-interaction-target",
        "Inventory destination namespace admission must precede malformed Drop subject admission"
    );
    error = rejection(planner, program(catalog, 512), frame, random);
    require(
        error.tag() == FailureTag::order_reference &&
            wire_reference(wire_failure(error), FailureField::production_uid) == 999,
        "A selected Order must admit its exact owner-local recipe during preparation"
    );
}
