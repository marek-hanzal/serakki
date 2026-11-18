#include "movement/service/movement.hpp"
#include "outcome/service/outcome_executor.hpp"
#include "production/service/production.hpp"
#include "support/wire_fixture.hpp"

#include <array>
#include <stdexcept>
#include <vector>

namespace {
    using namespace serakki::test;
    using namespace serakki;

    void require(bool value, const char *message) {
        if (!value)
            throw std::runtime_error(message);
    }

    CounterReceipt counter(const WorldRead &read, ItemHandle item) {
        const auto value = read.counter(item, read.catalog().counter_slot(10));
        if (!value)
            throw std::runtime_error("Movement proof lost its Counter receipt");
        return *value;
    }

    Fixture authored() {
        return Fixture{
            {"items",
             {{"1",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 10}}})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 30},
                       {"root", {{"type", "counter"}, {"counterUid", 10}, {"max", 0}}}}}
                 )},
                {"interactions",
                 Fixture::array(
                     {{{"uid", 40},
                       {"on", "apply"},
                       {"selector", {{"type", "item"}, {"itemUid", 2}}},
                       {"dragged",
                        {{"type", "sequence"},
                         {"available", 30},
                         {"outcome",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                          )}}},
                       {"receiver",
                        {{"type", "sequence"},
                         {"available", 30},
                         {"outcome",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                          )}}}}}
                 )}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 10}}})}}},
              {"3", {{"ui", "detail"}, {"trigger", "open"}}},
              {"4",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"interactions",
                 Fixture::array(
                     {{{"uid", 41},
                       {"on", "apply"},
                       {"selector", {{"type", "item"}, {"itemUid", 2}}},
                       {"dragged",
                        {{"type", "roll"},
                         {"roll",
                          Fixture::array(
                              {{{"chance", 0.5},
                                {"outcome", Fixture::array({{{"type", "remove"}}})}}}
                          )}}},
                       {"receiver",
                        {{"type", "sequence"},
                         {"outcome",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                          )}}}}}
                 )}}},
              {"5",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 10}}})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 31},
                       {"root", {{"type", "counter"}, {"counterUid", 10}, {"max", 0}}}}}
                 )},
                {"interactions",
                 Fixture::array(
                     {{{"uid", 42},
                       {"on", "receive"},
                       {"selector", {{"type", "item"}, {"itemUid", 1}}},
                       {"dragged",
                        {{"type", "sequence"},
                         {"available", 31},
                         {"outcome",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                          )}}},
                       {"receiver",
                        {{"type", "sequence"},
                         {"available", 31},
                         {"outcome",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                          )}}}}}
                 )}}},
              {"6",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"interactions",
                 Fixture::array(
                     {{{"uid", 43},
                       {"on", "apply"},
                       {"selector", {{"type", "item"}, {"itemUid", 2}}},
                       {"dragged",
                        {{"type", "roll"},
                         {"roll",
                          Fixture::array(
                              {{{"chance", 0.5},
                                {"outcome",
                                 Fixture::array(
                                     {{{"type", "item"},
                                       {"subject", "item"},
                                       {"itemUid", 3},
                                       {"quantity", {{"min", 1000}, {"max", 1000}}}}}
                                 )}}}
                          )}}}}}
                 )}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 100}, {"width", 5}, {"height", 5}, {"board", Fixture::array()}},
                  {{"uid", 101},
                   {"width", 5},
                   {"height", 5},
                   {"mask", Fixture::array({{{"x", 1}, {"y", 0}}, {{"x", 0}, {"y", 1}}})},
                   {"board", Fixture::array()}},
                  {{"uid", 102}, {"width", 5}, {"height", 5}, {"board", Fixture::array()}},
                  {{"uid", 103}, {"width", 3}, {"height", 3}, {"board", Fixture::array()}}}
             )},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"start",
             {{"currentSpaceUid", 100}, {"time", 0}, {"initialSpaceUids", Fixture::array({100})}}}};
    }

    void sealed_nearer_target_does_not_hide_reachable_target() {
        auto definitions = authored();
        auto &board = definitions["spaces"][0];
        board["width"] = 7;
        board["height"] = 9;
        board["mask"] = Fixture::array();
        for (const auto point : std::array<GridPoint, 8>{
                 {{1, 3}, {2, 3}, {3, 3}, {1, 4}, {3, 4}, {1, 5}, {2, 5}, {3, 5}}})
            board["mask"].push_back({{"x", point.x}, {"y", point.y}});
        const Catalog catalog{FixtureInput(definitions)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Conditions conditions(catalog);
        OutcomePlanner planner(catalog, conditions);
        Production production(catalog, conditions);
        Movement movement(catalog, conditions, planner);
        OutcomeExecutor executor(catalog, planner, production, movement);
        ReceiptArena receipts;
        UndoScope attempt(world.memory());
        const auto home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        const auto source = world.create_item(catalog.item_slot(1), home, 0, 4);
        const auto lower = world.create_item(catalog.item_slot(2), home, 6, 6);
        const auto sealed = world.create_item(catalog.item_slot(2), home, 2, 4);
        const auto upper = world.create_item(catalog.item_slot(2), home, 6, 2);
        world.settle_construction();
        Random random({1, 2, 3, 4});
        const auto words = random.words();
        std::uint16_t budget = 128;
        const SelectedMove move{world.read().item_id(source),
                                {1, catalog.item_slot(1)},
                                Selector{SelectorKind::item, {2, catalog.item_slot(2)}}};
        for (unsigned step = 0; step < 8; ++step) {
            require(
                movement.move(world, receipts, move, world.read(), random, budget, executor)
                    .has_value(),
                "A sealed nearer target hid a reachable route"
            );
            if (step == 0)
                require(
                    world.read().location(source) == BoardLocation{home, 0, 3},
                    "Equal route lengths lost the row-first initial step"
                );
            if (step < 7)
                require(
                    counter(world.read(), upper).value.number() == 0,
                    "The reachable target received contact before its eighth move"
                );
        }
        require(
            counter(world.read(), source).value.number() == 1 &&
                counter(world.read(), upper).value.number() == 1 &&
                counter(world.read(), lower).value.number() == 0 &&
                counter(world.read(), sealed).value.number() == 0 && random.words() == words,
            "Routing lost the reachable row-first target or consumed selection entropy"
        );
    }

    void blocked_diagonal_then_open_orthogonal_contact() {
        auto definitions = authored();
        auto &board = definitions["spaces"][0];
        board["width"] = 2;
        board["height"] = 2;
        board["mask"] = Fixture::array({{{"x", 0}, {"y", 1}}});
        const Catalog catalog{FixtureInput(definitions)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Conditions conditions(catalog);
        OutcomePlanner planner(catalog, conditions);
        Production production(catalog, conditions);
        Movement movement(catalog, conditions, planner);
        OutcomeExecutor executor(catalog, planner, production, movement);
        ReceiptArena receipts;
        UndoScope command(world.memory());
        const auto home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        const auto source = world.create_item(catalog.item_slot(1), home, 0, 0);
        const auto target = world.create_item(catalog.item_slot(2), home, 1, 1);
        const auto blocker = world.create_item(catalog.item_slot(3), home, 1, 0);
        world.settle_construction();
        Random random({1, 2, 3, 4});
        const auto words = random.words();
        std::uint16_t budget = 128;
        const SelectedMove move{world.read().item_id(source),
                                {1, catalog.item_slot(1)},
                                Selector{SelectorKind::item, {2, catalog.item_slot(2)}}};
        const auto blocked =
            movement.move(world, receipts, move, world.read(), random, budget, executor);
        require(
            !blocked &&
                std::get<MoveOutcome>(blocked.error().reason).reason == MoveReason::no_route &&
                world.read().location(source) == BoardLocation{home, 0, 0} &&
                random.words() == words && receipts.size() == 0,
            "A claimed orthogonal cell admitted an otherwise blocked diagonal route"
        );
        static_cast<void>(world.retire_item_tree(blocker));
        require(
            movement.move(world, receipts, move, world.read(), random, budget, executor)
                    .has_value() &&
                world.read().location(source) == BoardLocation{home, 1, 0} &&
                counter(world.read(), source).value.number() == 0 &&
                counter(world.read(), target).value.number() == 0,
            "Opening the orthogonal cell must admit the first move without early contact"
        );
        receipts.clear();
        require(
            movement.move(world, receipts, move, world.read(), random, budget, executor)
                    .has_value() &&
                world.read().location(source) == BoardLocation{home, 1, 0} &&
                counter(world.read(), source).value.number() == 1 &&
                counter(world.read(), target).value.number() == 1 && random.words() == words &&
                std::get<InteractionRecord>(receipts.at(1)).target == world.read().item_id(target),
            "A second move did not contact the diagonal target through the open orthogonal path"
        );
    }

    void route_read_observation_and_reuse() {
        const Catalog catalog{FixtureInput(authored())};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        ItemHandle source, target;
        Identity home = 0;
        {
            UndoScope setup(world.memory());
            home = world.initialize_space(catalog.space_slot(100), 0);
            world.navigate(home);
            source = world.create_item(catalog.item_slot(1), home, 0, 1);
            target = world.create_item(catalog.item_slot(2), home, 2, 0);
            static_cast<void>(world.acquire_hold(target));
            world.settle_construction();
            setup.commit();
        }
        ReadFence guard(world.memory());
        const auto old = world.read(guard);
        {
            const auto board = old.route_read(source);
            if (!board)
                throw std::runtime_error("The route read proof lost its source Board.");
            const auto endpoint = board->occupant(2, 0);
            if (!endpoint)
                throw std::runtime_error("The route read proof lost its occupied endpoint.");
            require(
                board->indexed() && board->geometry().uid == 100 &&
                    board->occupied_rows()[0] == 4 && board->occupied_rows()[1] == 1 &&
                    endpoint->handle == target && board->held(*endpoint) &&
                    board->position(*endpoint) == GridPoint{2, 0},
                "Resolved route rows/facts did not share one pinned observation."
            );
        }
        UndoScope reset(world.memory());
        static_cast<void>(world.reset_space(home, catalog.space_slot(102)));
        const auto successor = world.create_item(catalog.item_slot(3), home, 4, 4);
        world.settle_construction();
        {
            const auto board = old.route_read(source);
            if (!board)
                throw std::runtime_error("An old route frame lost its retired source.");
            const auto endpoint = board->occupant(2, 0);
            if (!endpoint)
                throw std::runtime_error("An old route frame lost its retired endpoint.");
            require(
                board->geometry().uid == 100 && endpoint->handle == target &&
                    board->held(*endpoint) && board->occupied_rows()[0] == 4 &&
                    board->occupied_rows()[4] == 0 &&
                    (successor.slot == source.slot || successor.slot == target.slot),
                "Reset/physical reuse changed a later borrow from the pinned old route frame."
            );
        }
        {
            const auto current = world.read();
            const auto board = current.route_read(successor);
            if (!board)
                throw std::runtime_error("The current route frame lost its successor.");
            require(
                board->geometry().uid == 102 && board->occupied_rows()[0] == 0 &&
                    board->occupied_rows()[4] == 16 && !board->occupant(2, 0),
                "The current route frame retained old occupied cells or geometry."
            );
        }
    }

    void provisional_route_keeps_actual_rows() {
        auto config = authored();
        config["spaces"][0]["board"] = Fixture::array(
            {{{"itemUid", 1}, {"x", 0}, {"y", 1}},
             {{"itemUid", 2}, {"x", 1}, {"y", 1}},
             {{"itemUid", 2}, {"x", 1}, {"y", 1}},
             {{"itemUid", 2}, {"x", 255}, {"y", 0}}}
        );
        const Catalog catalog{FixtureInput(config)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Conditions conditions(catalog);
        OutcomePlanner planner(catalog, conditions);
        Production production(catalog, conditions);
        Movement movement(catalog, conditions, planner);
        OutcomeExecutor executor(catalog, planner, production, movement);
        ReceiptArena receipts;
        UndoScope command(world.memory());
        const auto home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        const auto current = world.read();
        const auto source = current.first_item();
        const auto first = current.next_local_item(source);
        const auto last = current.next_local_item(first);
        {
            const auto board = current.route_read(source);
            if (!board)
                throw std::runtime_error("The provisional route proof lost its Board.");
            std::size_t rows = 0, duplicates = 0;
            bool wide = false;
            for (auto item = board->first_item(); item; item = board->next_item(*item)) {
                const auto point = board->position(*item);
                ++rows;
                duplicates += point == GridPoint{1, 1};
                wide = wide || point.x == 255;
            }
            require(
                !board->indexed() && rows == 4 && duplicates == 2 && wide,
                "Provisional routing collapsed duplicate/wide canonical rows into an indexed "
                "grid."
            );
        }
        {
            const auto wide = current.next_local_item(last);
            ReadFence pinned(world.memory());
            const auto old = world.read(pinned);
            UndoScope attempt(world.memory());
            world.swap_items(first, wide);
            world.relocate_item(first, {home, 3, 2});
            const auto room_handle = world.read().find_room(home);
            if (!room_handle)
                throw std::runtime_error("Provisional movement proof lost its Space");
            const auto room = *room_handle;
            require(
                !world.read().board_indexed(room) && world.read().first_item(room) == source &&
                    world.read().next_local_item(source) == first &&
                    world.read().next_local_item(first) == last &&
                    world.read().next_local_item(last) == wide &&
                    world.read().next_local_item(wide).slot == no_slot &&
                    world.read().location(first) == BoardLocation{home, 3, 2} &&
                    world.read().location(last) == BoardLocation{home, 1, 1} &&
                    world.read().location(wide) == BoardLocation{home, 1, 1} &&
                    world.read().population_count({}, Reach::board, {home, 0, 0}) == 4 &&
                    world.read().occupied_row(room, 1) == 3 &&
                    world.read().occupied_row(room, 2) == 8 &&
                    old.location(first) == BoardLocation{home, 1, 1} &&
                    old.location(wide) == BoardLocation{home, 255, 0} &&
                    old.occupied_row(room, 1) == 3 && old.occupied_row(room, 2) == 0,
                "Provisional coordinates substituted grid facts or collapsed duplicate/wide rows"
            );
            const auto cursor = issuer.cursor();
            bool refused = false;
            try {
                world.relocate_item(source, {home, 1, 1});
            } catch (const Failure &error) {
                refused = error.tag() == FailureTag::placement;
            }
            require(
                refused && issuer.cursor() == cursor,
                "Provisional same-Board placement ignored an actual duplicate occupant"
            );
            attempt.rollback();
            require(
                current.location(first) == old.location(first) &&
                    current.location(wide) == old.location(wide) &&
                    current.revision(first) == old.revision(first) &&
                    current.revision(wide) == old.revision(wide) &&
                    current.next_local_item(first) == last &&
                    current.next_local_item(last) == wide && current.occupied_row(room, 1) == 3 &&
                    current.occupied_row(room, 2) == 0 && !current.board_indexed(room),
                "Provisional same-Board rollback lost exact rows, revisions or canonical order"
            );
        }
        Random random({1, 2, 3, 4});
        const auto words = random.words();
        std::uint16_t budget = 128;
        const SelectedMove move{current.item_id(source),
                                {1, catalog.item_slot(1)},
                                Selector{SelectorKind::item, {2, catalog.item_slot(2)}}};
        const auto status = movement.move(world, receipts, move, current, random, budget, executor);
        require(
            status.has_value() &&
                std::get<InteractionRecord>(receipts.at(1)).target == current.item_id(last) &&
                counter(world.read(), first).value.number() == 0 &&
                counter(world.read(), last).value.number() == 1 && random.words() == words,
            "Provisional route changed last-matching endpoint order or invented a draw."
        );
    }
} // namespace

void run_movement_tests() {
    sealed_nearer_target_does_not_hide_reachable_target();
    blocked_diagonal_then_open_orthogonal_contact();
    route_read_observation_and_reuse();
    provisional_route_keeps_actual_rows();
    const Catalog catalog{FixtureInput(authored())};
    IdentityIssuer issuer;
    World world(catalog, issuer);
    Conditions conditions(catalog);
    OutcomePlanner planner(catalog, conditions);
    Production production(catalog, conditions);
    Movement movement(catalog, conditions, planner);
    OutcomeExecutor executor(catalog, planner, production, movement);
    ReceiptArena receipts;
    Identity home = 0, corner = 0, open = 0, inventory = 0;
    ItemHandle source, top, bottom, inert, receiver, blocked_source, wanderer, corner_source,
        corner_target, parent, child;
    {
        UndoScope setup(world.memory());
        home = world.initialize_space(catalog.space_slot(100), 0);
        corner = world.initialize_space(catalog.space_slot(101), 0);
        open = world.initialize_space(catalog.space_slot(102), 0);
        world.navigate(home);
        source = world.create_item(catalog.item_slot(1), home, 0, 1);
        top = world.create_item(catalog.item_slot(2), home, 2, 0);
        bottom = world.create_item(catalog.item_slot(2), home, 2, 2);
        inert = world.create_item(catalog.item_slot(3), home, 4, 4);
        receiver = world.create_item(catalog.item_slot(5), home, 3, 3);
        blocked_source = world.create_item(catalog.item_slot(6), home, 3, 1);
        wanderer = world.create_item(catalog.item_slot(3), open, 2, 2);
        corner_source = world.create_item(catalog.item_slot(1), corner, 0, 0);
        corner_target = world.create_item(catalog.item_slot(2), corner, 4, 4);
        parent = world.create_item(catalog.item_slot(4), open, 4, 4);
        inventory = world.initialize_space(catalog.space_slot(103), world.read().item_id(parent));
        child = world.create_item(catalog.item_slot(2), inventory, 0, 0);
        world.settle_construction();
        setup.commit();
    }
    const CatalogReference source_definition{1, catalog.item_slot(1)};
    const Selector item_target{SelectorKind::item, {2, catalog.item_slot(2)}};
    const auto source_id = world.read().item_id(source);
    const auto top_id = world.read().item_id(top);
    {
        UndoScope attempt(world.memory());
        Random random({1, 2, 3, 4});
        const auto words = random.words();
        std::uint16_t budget = 128;
        const SelectedMove move{source_id, source_definition, item_target};
        require(
            movement.move(world, receipts, move, world.read(), random, budget, executor)
                    .has_value() &&
                world.read().location(source) == BoardLocation{home, 1, 0} && budget == 127 &&
                random.words() == words && receipts.size() == 2,
            "Nearest routing changed row-major target/first-step ties or consumed entropy"
        );
        const auto cursor = issuer.cursor();
        require(
            movement.move(world, receipts, move, world.read(), random, budget, executor)
                    .has_value() &&
                counter(world.read(), source).value.number() == 1 &&
                counter(world.read(), top).value.number() == 1 &&
                world.read().location(source) == BoardLocation{home, 1, 0} &&
                issuer.cursor() == cursor + 3,
            "Contact did not prepare both captured gates before owner revision and branch writes"
        );
        require(
            std::holds_alternative<MovementRecord>(receipts.at(2)) &&
                std::holds_alternative<InteractionRecord>(receipts.at(3)) &&
                std::get<InteractionRecord>(receipts.at(3)).via_move &&
                std::get<InteractionRecord>(receipts.at(3)).target == top_id,
            "Contact prefixes followed branch facts or rebound an endpoint after mutation"
        );
        receipts.clear();
    }
    {
        UndoScope attempt(world.memory());
        Random random({1, 2, 3, 4}), expected({1, 2, 3, 4});
        const std::array<GridPoint, 8> neighbors{
            {{1, 1}, {2, 1}, {3, 1}, {1, 2}, {3, 2}, {1, 3}, {2, 3}, {3, 3}}};
        const auto choice = expected.integer(0, neighbors.size(), true);
        std::uint16_t budget = 128;
        const SelectedMove wander{world.read().item_id(wanderer), {3, catalog.item_slot(3)}, {}};
        require(
            movement.move(world, receipts, wander, world.read(), random, budget, executor)
                    .has_value() &&
                world.read().location(wanderer) ==
                    BoardLocation{open, neighbors[choice].x, neighbors[choice].y} &&
                random.words() == expected.words(),
            "Wander must choose one row-major legal neighbor with exactly one ordinary draw"
        );
        const auto words = random.words();
        const auto cursor = issuer.cursor();
        const SelectedMove trapped{world.read().item_id(corner_source),
                                   source_definition,
                                   item_target};
        const auto status =
            movement.move(world, receipts, trapped, world.read(), random, budget, executor);
        require(
            !status &&
                std::get<MoveOutcome>(status.error().reason).reason == MoveReason::no_route &&
                world.read().location(corner_source) == BoardLocation{corner, 0, 0} &&
                random.words() == words && issuer.cursor() == cursor,
            "Diagonal routing crossed blocked orthogonal cells or drew on a blocked route"
        );
        receipts.clear();
    }
    {
        UndoScope attempt(world.memory());
        Random random({1, 2, 3, 4});
        const auto result = movement.receive(
            world,
            receipts,
            {source_id,
             world.read().revision(source),
             world.read().item_id(receiver),
             world.read().revision(receiver)},
            world.read(),
            random,
            executor
        );
        require(
            result.event.receive && counter(world.read(), source).value.number() == 1 &&
                counter(world.read(), receiver).value.number() == 1 && result.source_after &&
                result.target_after &&
                receipts.capture(result.source_before).revision != world.read().revision(source),
            "Receive lost captured Self gates, independent terminal values or receiver-owner "
            "ordering"
        );
        std::vector<Identity> changes;
        for (std::size_t index = 0; index < receipts.size(); ++index)
            if (const auto *value = std::get_if<CounterRecord>(&receipts.at(index)))
                changes.push_back(value->item);
        require(
            changes == std::vector<Identity>{world.read().item_id(receiver), source_id},
            "Receive must apply receiver then dragged after preparing both branches"
        );
        receipts.clear();
    }
    {
        UndoScope attempt(world.memory());
        Random random({1, 2, 3, 4});
        const auto hold = world.acquire_hold(source);
        const auto revision = world.read().revision(source);
        const DropCommand stale =
            ExactDropCommand{hold,
                             {source_id, revision, world.read().location(source)},
                             world.read().location(top),
                             ExactDropOccupant{top_id, world.read().revision(top) + 1}};
        const auto cursor = issuer.cursor();
        const auto rejected = movement.drop(world, receipts, stale, world.read(), random, executor);
        require(
            std::get<DropRejected>(rejected).reason == DropRejectedReason::stale_target &&
                !world.read().hold(source) && issuer.cursor() == cursor && receipts.size() == 0,
            "A rejected player drop did not retain its successful hold release"
        );
        const DropCommand ignored =
            ExactDropCommand{0,
                             {source_id, revision + 1, world.read().location(source)},
                             world.read().location(source),
                             {}};
        require(
            std::holds_alternative<DropIgnored>(
                movement.drop(world, receipts, ignored, world.read(), random, executor)
            ),
            "Exact same-location drop incorrectly admitted its stale reference first"
        );
        const DropCommand swap =
            SemanticDropCommand{0,
                                {world.read().item_id(inert), 3, world.read().location(inert)},
                                world.read().location(bottom),
                                SemanticDropOccupant{world.read().item_id(bottom), 2}};
        const auto swapped = movement.drop(world, receipts, swap, world.read(), random, executor);
        require(
            std::holds_alternative<DropSwapped>(swapped) && issuer.cursor() == cursor + 2 &&
                world.read().location(inert) == BoardLocation{home, 2, 2} &&
                world.read().location(bottom) == BoardLocation{home, 4, 4},
            "Player swap failed atomic occupancy or exact source/target revision issuance"
        );
        receipts.clear();
    }
    {
        UndoScope attempt(world.memory());
        Random random({1, 2, 3, 4});
        const auto words = random.words();
        const auto cursor = issuer.cursor();
        const auto revision = world.read().revision(blocked_source);
        const DropCommand command = SemanticDropCommand{
            0,
            {world.read().item_id(blocked_source), 6, world.read().location(blocked_source)},
            world.read().location(top),
            SemanticDropOccupant{top_id, 2}};
        const auto result = movement.drop(world, receipts, command, world.read(), random, executor);
        require(
            std::get<DropRejected>(result).reason == DropRejectedReason::blocked &&
                issuer.cursor() == cursor + 1 && random.words() != words &&
                world.read().revision(blocked_source) == revision && receipts.size() == 0,
            "Blocked contact lost retained preparation entropy/burned ID or leaked its "
            "World/receipt writes"
        );
    }
    {
        UndoScope command(world.memory());
        Random candidate({1, 2, 3, 4});
        const auto words = candidate.words();
        const auto cursor = issuer.cursor();
        const auto parent_id = world.read().item_id(parent), child_id = world.read().item_id(child);
        bool refused = false;
        try {
            static_cast<void>(movement.receive(
                world,
                receipts,
                {parent_id, world.read().revision(parent), child_id, world.read().revision(child)},
                world.read(),
                candidate,
                executor
            ));
        } catch (const Failure &error) {
            refused = error.tag() == FailureTag::interaction &&
                      wire_failure(error).at("detail").at("reason") == "subject-changed" &&
                      wire_failure(error).at("detail").at("itemId") == child_id;
        }
        receipts.clear();
        require(
            refused && issuer.cursor() == cursor + 1 && candidate.words() != words &&
                world.read().find_item(parent_id) == parent &&
                world.read().find_item(child_id) == child && world.read().find_room(inventory),
            "A later changed interaction subject did not reject the whole prepared sibling scope"
        );
    }
}
