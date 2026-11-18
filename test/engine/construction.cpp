#include "support/wire_fixture.hpp"
#include "world/service/world.hpp"

#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"
#include "production/service/material_allocator.hpp"

#include <stdexcept>
#include <string_view>

namespace {
    using namespace serakki::test;
    using namespace serakki;

    void require(bool condition, const char *message) {
        if (!condition)
            throw std::runtime_error(message);
    }

    template <typename Operation> Failure rejection(Operation operation) {
        try {
            operation();
        } catch (const Failure &failure) {
            return failure;
        }
        throw std::runtime_error("The construction proof expected rejection.");
    }

    Fixture authored() {
        return Fixture{
            {"items",
             {{"1",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"groups", Fixture::array()},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 5}, {"min", 0}, {"max", 10}}})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}})}}},
                {"interval", Fixture::array()}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"groups", Fixture::array()},
                {"interval", Fixture::array()}}}}},
            {"spaces",
             Fixture::array({{{"uid", 100},
                              {"width", 4},
                              {"height", 4},
                              {"mask", Fixture::array({{{"x", 1}, {"y", 1}}})},
                              {"atmosphereUid", 200},
                              {"board", Fixture::array()}},
                             {{"uid", 101},
                              {"width", 2},
                              {"height", 2},
                              {"mask", Fixture::array()},
                              {"atmosphereUid", 200},
                              {"board", Fixture::array()}},
                             {{"uid", 102},
                              {"width", 3},
                              {"height", 3},
                              {"mask", Fixture::array()},
                              {"atmosphereUid", 201},
                              {"board",
                               Fixture::array({{{"itemUid", 1}, {"x", 0}, {"y", 0}},
                                               {{"itemUid", 2}, {"x", 2}, {"y", 2}}})}}})},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"groups", Fixture::array()},
            {"atmospheres",
             Fixture::array({{{"uid", 200}, {"lighting", {{"phases", Fixture::array()}}}},
                             {{"uid", 201}, {"lighting", {{"phases", Fixture::array()}}}}})},
            {"start",
             {{"time", 900},
              {"currentSpaceUid", 100},
              {"initialSpaceUids", Fixture::array({100})}}}};
    }

    Identity start(World &world) {
        for (const auto reference : world.catalog().startup().initial_spaces)
            static_cast<void>(world.initialize_space(reference.slot, 0));
        const auto home = world.read().find_address(0, world.catalog().startup().current_space.uid);
        if (!home)
            throw std::runtime_error("The construction proof lost its home.");
        const auto id = world.read().room_id(*home);
        world.navigate(id);
        return id;
    }

    // Existing World scenarios use valid empty initial Boards. These prefixes prove
    // the new raw-row construction boundary rather than another ingress-shape matrix.
    void actual_birth_prefixes() {
        auto source = authored();
        source["spaces"][0]["board"] = Fixture::array(
            {{{"itemUid", 1}, {"x", 0}, {"y", 0}}, {{"itemUid", 2}, {"x", "invalid"}, {"y", 0}}});
        {
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            const auto failure = rejection([&] {
                UndoScope command(world.memory());
                static_cast<void>(start(world));
            });
            require(failure.code() == FailureCode::runtime && issuer.cursor() == 1 &&
                        world.read().room_count() == 0,
                    "Deferred whole-Board decoding must precede every Item birth in that Board.");
        }
        source = authored();
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 999}, {"x", 0}, {"y", 0}}});
        {
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            const auto failure = rejection([&] {
                UndoScope command(world.memory());
                static_cast<void>(start(world));
            });
            require(failure.tag() == FailureTag::item &&
                        wire_failure(failure).at("itemUid") == 999 && issuer.cursor() == 2 &&
                        world.read().room_count() == 0,
                    "A missing initial Item must consume its actual Item ID after the Space ID.");
        }
        source = authored();
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 256}, {"y", 0}}});
        {
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            const auto failure = rejection([&] {
                UndoScope command(world.memory());
                static_cast<void>(start(world));
            });
            require(failure.code() == FailureCode::runtime && !failure.tag() &&
                        issuer.cursor() == 3 &&
                        std::string_view(failure.what()) ==
                            "Fresh Item position exceeds admitted Board storage." &&
                        world.read().item_count() == 0,
                    "Wide initial storage rejection must follow Item and revision issuance.");
        }
        source = authored();
        source["items"]["1"]["interval"] = Fixture::array({{{"uid", "invalid"},
                                                            {"intervalMs", 100},
                                                            {"type", "sequence"},
                                                            {"outcome", Fixture::array()}}});
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 0}, {"y", 0}}});
        {
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            const auto failure = rejection([&] {
                UndoScope command(world.memory());
                static_cast<void>(start(world));
            });
            require(failure.code() == FailureCode::runtime && issuer.cursor() == 3 &&
                        world.read().item_count() == 0,
                    "A deferred Interval UID fault must keep its actual fresh-birth prefix.");
        }
        source = authored();
        source["items"]["1"]["interval"] = Fixture::array({{{"uid", 30},
                                                            {"intervalMs", 50},
                                                            {"type", "sequence"},
                                                            {"outcome", Fixture::array()}}});
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 0}, {"y", 0}}});
        {
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            const auto failure = rejection([&] {
                UndoScope command(world.memory());
                static_cast<void>(start(world));
                const auto item = world.read().first_item();
                const auto captured = world.read().capture(item);
                require(captured.schedule && !captured.schedule->empty() &&
                            captured.schedule->front().remaining_ms == 50,
                        "A provisional timer must retain its real admitted default.");
                world.settle_construction();
            });
            require(failure.code() == FailureCode::runtime && issuer.cursor() == 3 &&
                        std::string_view(failure.what()) ==
                            "Interval period is outside its domain.",
                    "Interval period domain admission moved before canonical construction.");
        }
        source = authored();
        source["start"]["initialSpaceUids"] = Fixture::array({100, 101});
        source["spaces"][0]["board"] = Fixture::array(
            {{{"itemUid", 1}, {"x", 1}, {"y", 1}}, {{"itemUid", 2}, {"x", 0}, {"y", 0}}});
        source["spaces"][1]["board"] = Fixture::array({{{"itemUid", 2}, {"x", 2}, {"y", 0}}});
        {
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            const auto failure = rejection([&] {
                UndoScope command(world.memory());
                static_cast<void>(start(world));
                world.settle_construction();
            });
            const auto issues = wire_failure(failure).at("result").at("issues");
            require(failure.tag() == FailureTag::runtime && issuer.cursor() == 8 &&
                        issues.size() == 2 && issues[0].at("itemId") == 2 &&
                        issues[1].at("itemId") == 7 &&
                        issues[0].at("location").at("position").at("x") == 1 &&
                        world.read().room_count() == 0,
                    "Geometry and mask admission must follow every actual initial-Space birth.");
        }
        source = authored();
        source["start"]["initialSpaceUids"] = Fixture::array({100, 101});
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 64}, {"y", 0}}});
        source["spaces"][1]["board"] = Fixture::array({{{"itemUid", 999}, {"x", 0}, {"y", 0}}});
        {
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            const auto failure = rejection([&] {
                UndoScope command(world.memory());
                static_cast<void>(start(world));
                world.settle_construction();
            });
            require(failure.tag() == FailureTag::item &&
                        wire_failure(failure).at("itemUid") == 999 && issuer.cursor() == 5 &&
                        world.read().room_count() == 0,
                    "Earlier geometry must not hide a later initial-Space birth fault.");
        }
    }

    void provisional_observation_and_settlement() {
        auto source = authored();
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 255}, {"y", 0}},
                                                       {{"itemUid", 2}, {"x", 255}, {"y", 0}},
                                                       {{"itemUid", 2}, {"x", 254}, {"y", 0}}});
        const Catalog catalog{FixtureInput(source)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        UndoScope command(world.memory());
        const auto home = start(world);
        const auto room = world.read().find_room(home);
        if (!room)
            throw std::runtime_error("The provisional observation proof lost its room.");
        const Selector any;
        const Selector second{SelectorKind::item, {2, catalog.item_slot(2)}};
        require(
            !world.read().board_indexed(*room) &&
                world.read().population_count(any, Reach::self, {home, 255, 0}) == 2 &&
                world.read().population_count(any, Reach::adjacent, {home, 255, 0}) == 1 &&
                world.read().cell_matches(*room, 255, 0, second),
            "Provisional cell facts must inspect every actual row without compact-grid aliasing.");
        const auto failure = rejection([&] {
            world.settle_construction();
        });
        const auto issues = wire_failure(failure).at("result").at("issues");
        require(
            issuer.cursor() == 7 && failure.tag() == FailureTag::runtime && issues.size() == 4 &&
                issues[0].at("itemId") == 2 &&
                issues[0].at("location").at("position").at("x") == 255 &&
                issues[3].at("type") == "location:occupied" &&
                issues[3].at("itemIds") == Fixture::array({2, 4}),
            "Complete construction admission lost actual wide coordinates, roles or issue order.");
        ReadFence fence(world.memory());
        const auto old = world.read(fence);
        const auto first = world.read().first_item();
        const auto surviving = world.read().next_item(first);
        const auto last = world.read().next_item(surviving);
        MaterialAllocator materials(catalog);
        CatalogRecipe recipe;
        recipe.materials.push_back({{second, Reach::self}, 1});
        const bool ready = materials.ready(old, first, recipe);
        materials.admit(recipe);
        require(ready && !materials.resolve_admitted(old, first, recipe) &&
                    materials.claims().size() == 1 && materials.claims().front().item == surviving,
                "A provisional shared cell must expose the other payable Item at Self reach.");
        static_cast<void>(world.retire_item_tree(first));
        static_cast<void>(world.retire_item_tree(last));
        world.relocate_item(surviving, {home, 0, 0});
        world.settle_construction();
        require(world.read().board_indexed(*room) &&
                    world.read().occupant(home, 0, 0) == surviving &&
                    old.population_count(any, Reach::self, {home, 255, 0}) == 2 &&
                    old.cell_matches(*room, 255, 0, second) && !old.board_indexed(*room),
                "Settlement or cleanup must not replace a pinned provisional observation.");
    }

    void actual_foreign_counter_defaults() {
        auto source = authored();
        source["items"]["1"]["counters"] =
            Fixture::array({{{"uid", 999}, {"initial", 1}, {"min", 0}},
                            {{"uid", 999}, {"initial", 2}, {"min", 0}}});
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 0}, {"y", 0}}});
        const Catalog catalog{FixtureInput(source)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        UndoScope command(world.memory());
        const auto home = start(world);
        const auto item = world.read().first_item();
        const auto captured = world.read().capture(item);
        require(captured.counters && captured.counters->size() == 1 &&
                    captured.counters->front().uid == 999 &&
                    captured.counters->front().state.value.number() == 2,
                "Foreign initial Counters must retain one actual last-authored canonical receipt.");
        const auto failure = rejection([&] {
            world.settle_construction();
        });
        const auto issue = wire_failure(failure).at("result").at("issues").front();
        require(failure.tag() == FailureTag::runtime && issue.at("type") == "item:counter" &&
                    issue.at("counterUid") == 999 && issue.at("reason") == "unexpected" &&
                    issuer.cursor() == 3,
                "Foreign Counter defaults must reach complete semantic admission after the birth "
                "prefix.");
        static_cast<void>(world.retire_item_tree(item));
        const auto successor = world.create_item(catalog.item_slot(2), home, 0, 0);
        world.settle_construction();
        require(!world.read().capture(successor).counters && world.read().item_count() == 1,
                "Retiring a foreign Counter receipt leaked its sparse membership into slot reuse.");
    }

    void reset_lifetime_and_rollback() {
        const Catalog catalog{FixtureInput(authored())};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Identity home = 0, inventory = 0, nested = 0;
        ItemHandle owner, child, deep;
        JobHandle owner_job, child_job;
        {
            UndoScope setup(world.memory());
            home = start(world);
            owner = world.create_item(catalog.item_slot(1), home, 0, 0);
            inventory =
                world.initialize_space(catalog.space_slot(101), world.read().item_id(owner));
            child = world.create_item(catalog.item_slot(1), inventory, 0, 0);
            nested = world.initialize_space(catalog.space_slot(101), world.read().item_id(child));
            deep = world.create_item(catalog.item_slot(2), nested, 0, 0);
            owner_job = world.create_job(owner, catalog.recipe_slot(catalog.item_slot(1), 40));
            child_job = world.create_job(child, catalog.recipe_slot(catalog.item_slot(1), 40));
            world.select_atmosphere(inventory, 201, 1);
            world.select_atmosphere(nested, 201, 1);
            static_cast<void>(world.acquire_hold(owner));
            static_cast<void>(world.acquire_hold(child));
            static_cast<void>(world.acquire_hold(deep));
            world.navigate(nested);
            world.settle_construction();
            setup.commit();
        }
        const auto child_id = world.read().item_id(child);
        const auto deep_id = world.read().item_id(deep);
        const auto cursor = issuer.cursor();
        {
            ReadFence fence(world.memory());
            const auto old = world.read(fence);
            UndoScope reset(world.memory());
            const auto result = world.reset_space(inventory, catalog.space_slot(102));
            const auto room = world.read().find_room(inventory);
            const auto home_room = world.read().find_room(home);
            if (!room || !home_room)
                throw std::runtime_error("The reset proof lost its affected or home Space.");
            require(result.space == inventory && result.previous_definition == 101 &&
                        result.active_definition == 102 && result.retired.items.size() == 2 &&
                        result.retired.items[0].id == child_id &&
                        result.retired.items[1].id == deep_id && result.created.size() == 2 &&
                        result.retired.evacuated_from == nested &&
                        result.retired.evacuated_to == home && result.evacuated_definition == 101,
                    "Reset lost its stable address, captured removal order or exact destroyed-view "
                    "metadata.");
            require(
                world.read().find_address(world.read().item_id(owner), 101) == room &&
                    world.read().room_active_definition(*room) == catalog.space_slot(102) &&
                    world.read().find_job(owner_job.id) == owner_job &&
                    !world.read().find_job(child_job.id) && !world.read().find_room(nested) &&
                    !world.read().atmosphere(*room) && !world.read().board_indexed(*room) &&
                    world.read().board_indexed(*home_room) && issuer.cursor() == cursor + 4,
                "Reset failed held-content lifetime priority, paid-work cleanup or affected-Board "
                "ownership.");
            world.settle_construction();
            require(world.read().board_indexed(*room) &&
                        world.read().occupant(inventory, 2, 2) == result.created[1] &&
                        old.find_item(child_id) == child && old.find_room(nested) &&
                        old.find_job(child_job.id) == child_job,
                    "Reset settlement changed its old observation or rebuilt the wrong active "
                    "geometry.");
        }
        require(
            world.read().find_item(child_id) == child && world.read().find_item(deep_id) == deep &&
                world.read().find_room(nested) &&
                world.read().find_job(child_job.id) == child_job &&
                world.read().current_space() == nested && issuer.cursor() == cursor + 4,
            "Reset rollback did not restore canonical lifetime/index state while retaining issued "
            "IDs.");
    }

    void certified_grid_and_clean_steps() {
        auto source = authored();
        source["music"] = {{"playlists", {{"300", Fixture::object()}, {"301", Fixture::object()}}},
                           {"defaultPlaylistUid", 300}};
        source["items"]["1"]["groups"] = Fixture::array({999});
        source["items"]["1"]["conditions"] = Fixture::array(
            {{{"uid", 50}, {"root", {{"type", "counter"}, {"counterUid", 999}, {"min", 0}}}}});
        source["items"]["1"]["interval"] =
            Fixture::array({{{"uid", 30},
                             {"intervalMs", 1000},
                             {"available", 50},
                             {"type", "sequence"},
                             {"outcome", "deferred malformed body"}}});
        const Catalog catalog{FixtureInput(source)};
        require(catalog.item(1)->default_receipts_valid && catalog.space(102)->initial_board_valid,
                "Unexecuted Conditions, Outcome bodies and unknown groups are not invalid default "
                "receipts.");
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Identity home = 0;
        {
            UndoScope setup(world.memory());
            home = start(world);
            world.settle_construction();
            setup.commit();
        }
        for (unsigned step = 0; step < 4; ++step) {
            UndoScope command(world.memory());
            const auto stamp = world.read().mutation_stamp();
            const auto cutoff = world.begin_step();
            world.finish_job_credit();
            world.begin_intervals();
            world.begin_atmospheres();
            world.advance_atmospheres(cutoff);
            world.finish_step();
            world.settle_construction();
            require(world.read().mutation_stamp() == stamp + 1 && world.read().item_count() == 0,
                    "Ordinary step settlement invented a mutation or a default Item.");
            world.assign_playlist(step % 2 ? 300 : 301);
            world.settle_construction();
            command.commit();
        }
        for (unsigned reset = 0; reset < 2; ++reset) {
            ReadFence fence(world.memory());
            const auto old = world.read(fence);
            const auto old_count = old.item_count();
            UndoScope command(world.memory());
            const auto created = world.reset_space(home, catalog.space_slot(102));
            const auto room = world.read().find_room(home);
            if (!room)
                throw std::runtime_error("The certified reset proof lost its Space.");
            require(!world.read().board_indexed(*room) && created.created.size() == 2,
                    "Certified reset must retain provisional reads until its final local grid "
                    "rebuild.");
            const auto stamp = world.read().mutation_stamp();
            world.settle_construction();
            require(
                world.read().board_indexed(*room) &&
                    world.read().occupant(home, 2, 2) == created.created[1] &&
                    old.item_count() == old_count && world.read().mutation_stamp() == stamp,
                "Certified grid settlement changed facts, old observations or canonical mutation "
                "provenance.");
            command.commit();
        }
    }

    void semantic_obligation_after_clean_settlement() {
        for (const bool short_period : {false, true}) {
            auto source = authored();
            source["music"] = {{"playlists", {{"300", Fixture::object()}}},
                               {"defaultPlaylistUid", 300}};
            if (short_period)
                source["items"]["2"]["interval"] =
                    Fixture::array({{{"uid", 30},
                                     {"intervalMs", 50},
                                     {"type", "sequence"},
                                     {"outcome", Fixture::array()}}});
            else
                source["items"]["2"]["counters"] =
                    Fixture::array({{{"uid", 999}, {"initial", 1}, {"min", 0}}});
            source["spaces"][2]["board"][1]["itemUid"] = 1;
            const Catalog catalog{FixtureInput(source)};
            IdentityIssuer issuer;
            World world(catalog, issuer);
            Identity home = 0;
            {
                UndoScope setup(world.memory());
                home = start(world);
                world.settle_construction();
                setup.commit();
            }
            UndoScope command(world.memory());
            const auto cursor = issuer.cursor();
            const auto bad = world.create_item(catalog.item_slot(2), home, 0, 0);
            const auto room = world.read().find_room(home);
            require(room && world.read().board_indexed(*room) && issuer.cursor() == cursor + 2,
                    "A deferred default must retain actual birth IDs even in an already indexed "
                    "Board.");
            const auto failure = rejection([&] {
                world.settle_construction();
            });
            if (short_period)
                require(
                    failure.code() == FailureCode::runtime && !failure.tag() &&
                        std::string_view(failure.what()) ==
                            "Interval period is outside its domain.",
                    "Short-period birth must defer its real domain error until final admission.");
            else
                require(
                    failure.tag() == FailureTag::runtime &&
                        wire_failure(failure).at("result").at("issues")[0].at("type") ==
                            "item:counter",
                    "A foreign actual default escaped admission because its Board was indexed.");

            world.assign_playlist(999);
            static_cast<void>(world.retire_item_tree(bad));
            const auto playlist_error = rejection([&] {
                world.settle_construction();
            });
            require(playlist_error.tag() == FailureTag::runtime &&
                        wire_failure(playlist_error).at("result").at("issues") ==
                            Fixture::array(
                                {{{"type", "music:playlist-missing"}, {"playlistUid", 999}}}),
                    "Removing one invalid lifetime must not clear another deferred obligation.");
            {
                UndoScope repair(world.memory());
                world.assign_playlist(300);
                static_cast<void>(world.reset_space(home, catalog.space_slot(102)));
                world.settle_construction();
                require(world.read().item_count() == 2,
                        "A valid certified reset did not settle its grid after semantic repair.");
            }
            const auto restored_error = rejection([&] {
                world.settle_construction();
            });
            require(
                restored_error.tag() == FailureTag::runtime &&
                    wire_failure(restored_error).at("result").at("issues")[0].at("playlistUid") ==
                        999 &&
                    world.read().item_count() == 0,
                "Rolling back a successful repair must restore its pending admission and grids.");
            world.assign_playlist(300);
            world.settle_construction();
            command.commit();
            world.settle_construction();
        }
    }

    void empty_new_and_current_zero_admission() {
        auto source = authored();
        source["music"] = {{"playlists", {{"300", Fixture::object()}}},
                           {"defaultPlaylistUid", 999}};
        const Catalog catalog{FixtureInput(source)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        const auto playlist_error = rejection([&] {
            world.settle_construction();
        });
        require(issuer.cursor() == 0 && world.read().room_count() == 0 &&
                    playlist_error.tag() == FailureTag::runtime &&
                    wire_failure(playlist_error).at("result").at("issues")[0].at("playlistUid") ==
                        999,
                "An empty new World must retain its deferred unknown default playlist.");
        world.assign_playlist(300);
        world.settle_construction();
        {
            UndoScope command(world.memory());
            const auto room = world.initialize_space(catalog.space_slot(101), 0);
            const auto unstarted = rejection([&] {
                world.settle_construction();
            });
            require(unstarted.code() == FailureCode::runtime && !unstarted.tag() &&
                        std::string_view(unstarted.what()) ==
                            "Only an empty unstarted world can omit current Space." &&
                        world.read().item_count() == 0 && world.read().find_room(room),
                    "A certified empty Board must not bypass current-zero World admission.");
            const auto home = world.initialize_space(catalog.space_slot(100), 0);
            world.navigate(home);
            world.settle_construction();
        }
        require(world.read().room_count() == 0 && !world.read().current_space(),
                "Outer rollback retained a repaired current-zero prefix.");
        world.settle_construction();
    }
} // namespace

void run_construction_tests() {
    actual_birth_prefixes();
    provisional_observation_and_settlement();
    actual_foreign_counter_defaults();
    reset_lifetime_and_rollback();
    certified_grid_and_clean_steps();
    semantic_obligation_after_clean_settlement();
    empty_new_and_current_zero_admission();
}
