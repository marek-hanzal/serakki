// long-file: 737 lines; one owner's native scenarios: Game view, publication and control through the Engine facade.
#include "session/service/engine.hpp"
#include "support/wire_fixture.hpp"
#include "wire/service/binary_reply.hpp"
#include <array>
#include <stdexcept>

namespace {
    using namespace serakki::test;
    using namespace serakki;

    void require(bool condition, const char *message) {
        if (!condition)
            throw std::runtime_error(message);
    }

    Fixture authored() {
        return Fixture{
            {"items",
             {{"1",
               {{"ui", "production"},
                {"trigger", "action"},
                {"artwork",
                 {{"materialUid", 200},
                  {"alternatives",
                   Fixture::array({{{"conditionUid", 30}, {"materialUid", 201}}})}}},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 10}}})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 30},
                       {"root", {{"type", "counter"}, {"counterUid", 10}, {"min", 1}}}}}
                 )},
                {"interval",
                 Fixture::array(
                     {{{"uid", 60},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome", Fixture::array()}}}
                 )},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"ui", "default"},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array(
                                {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                            )}}}}}
                   )}}}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"artwork", {{"materialUid", 200}, {"alternatives", Fixture::array()}}}}},
              {"3",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"artwork", {{"materialUid", 200}, {"alternatives", Fixture::array()}}},
                {"interactions",
                 Fixture::array(
                     {{{"uid", 50},
                       {"on", "apply"},
                       {"selector", {{"type", "item"}, {"itemUid", 2}}},
                       {"dragged",
                        {{"type", "sequence"},
                         {"outcome",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 999}, {"delta", 1}}}
                          )}}}}}
                 )}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 100},
                   {"width", 5},
                   {"height", 2},
                   {"board",
                    Fixture::array(
                        {{{"itemUid", 1}, {"x", 0}, {"y", 0}},
                         {{"itemUid", 2}, {"x", 1}, {"y", 0}},
                         {{"itemUid", 3}, {"x", 2}, {"y", 0}},
                         {{"itemUid", 2}, {"x", 3}, {"y", 0}}}
                    )}},
                  {{"uid", 101},
                   {"width", 2},
                   {"height", 2},
                   {"board", Fixture::array({{{"itemUid", 2}, {"x", 0}, {"y", 0}}})}}}
             )},
            {"counters", Fixture::array({{{"uid", 10}}, {{"uid", 888}}})},
            {"start",
             {{"time", 0},
              {"currentSpaceUid", 100},
              {"initialSpaceUids", Fixture::array({100, 101})}}}};
    }

    std::unique_ptr<Engine> create(
        const Fixture &config,
        const Fixture &initial = {{"kind", "new"}, {"random", Fixture::array({1, 2, 3, 4})}}
    ) {
        return Engine::create(FixtureInput(
            {{"config", config},
             {"preferences", {{"simpleMode", true}, {"cheats", true}}},
             {"initial", initial}}
        ));
    }

    Fixture snapshot(Engine &engine) {
        WireBytes bytes;
        BinaryReplyWriter writer(bytes);
        engine.append_snapshot(writer);
        return read_fixture(bytes.view());
    }

    Fixture query(Engine &engine, skb2::Query op, const Fixture &payload = Fixture::object()) {
        WireBytes bytes;
        BinaryReplyWriter writer(bytes);
        engine.append_query(FixtureInput({{"op", std::to_underlying(op)}, {"payload", payload}}), writer);
        return read_fixture(bytes.view());
    }

    Fixture last_command(const Engine &engine) {
        const auto last = engine.last_command();
        Fixture error = nullptr;
        if (last.failure) {
            WireBytes bytes;
            BinaryReplyWriter writer(bytes);
            writer.begin_value();
            writer.failure(*last.failure);
            error = read_fixture(bytes.view());
        }
        return {{"sequence", last.sequence},
                {"identityCursor", last.cursor},
                {"failed", last.failure != nullptr},
                {"events", last.events},
                {"error", error}};
    }

    Fixture command(Engine &engine, skb2::Command op, const Fixture &payload = Fixture::object()) {
        engine.execute(FixtureInput({{"op", std::to_underlying(op)}, {"payload", payload}}));
        return last_command(engine);
    }

    Fixture control(Engine &engine, skb2::Control op, const Fixture &payload) {
        WireBytes bytes;
        BinaryReplyWriter writer(bytes);
        engine.append_control(FixtureInput({{"op", std::to_underlying(op)}, {"payload", payload}}), writer);
        return read_fixture(bytes.view()).at("value");
    }

    Fixture instance(const Fixture &state, unsigned uid) {
        for (const auto &item : state.at("state").at("items"))
            if (item.at("itemUid") == uid)
                return item;
        throw std::runtime_error("Native view scenario lost its Item.");
    }

    Fixture reference(const Fixture &item) {
        return {{"itemId", item.at("id")},
                {"itemUid", item.at("itemUid")},
                {"location", item.at("location")}};
    }

    Fixture target(const Fixture &item) {
        return {{"kind", "slot"},
                {"location", item.at("location")},
                {"occupant", {{"itemId", item.at("id")}, {"itemUid", item.at("itemUid")}}}};
    }

    void select(Engine &engine, const Fixture &item) {
        static_cast<void>(control(
            engine,
            skb2::Control::view_set,
            {{"viewRevision", 1},
             {"boardObservationRevision", 1},
             {"detail",
              {{"watchId", 1}, {"target", {{"kind", "instance"}, {"itemId", item.at("id")}}}}}}
        ));
    }

    Fixture publication(Engine &engine, const Fixture &previous = nullptr) {
        if (previous.is_null())
            return query(engine, skb2::Query::publication_read, {{"previousBoard", nullptr}});
        Fixture actors = Fixture::array();
        for (const auto &actor : previous.at("actors"))
            actors.push_back(Fixture::array({actor[0], actor[1], actor[4]}));
        return query(
            engine,
            skb2::Query::publication_read,
            {{"previousBoard",
              {{"boardEpoch", previous.at("boardEpoch")},
               {"space", previous.at("space")},
               {"actors", actors}}}}
        );
    }

    void production_control_keeps_exact_job_and_projected_work() {
        auto config = authored();
        config["items"]["1"]["production"]["lines"][0]["input"] = Fixture::array(
            {{{"type", "materials"},
              {"query", {{"selector", {{"type", "item"}, {"itemUid", 2}}}, {"distance", "close"}}},
              {"quantity", 1}}}
        );
        config["spaces"][0]["board"].push_back({{"itemUid", 2}, {"x", 1}, {"y", 1}});
        auto engine = create(config);
        require(!command(*engine, skb2::Command::game_start).at("failed"), "Production control fixture failed.");
        const auto owner = instance(snapshot(*engine), 1);
        select(*engine, owner);
        const auto baseline = publication(*engine);
        require(
            query(*engine, skb2::Query::publication_context).at("hasBoardFacts") == false,
            "A fresh selection unexpectedly requested previous Board actors."
        );
        const auto &board = baseline.at("view").at("board");
        constexpr std::size_t shortcut_column = 6;
        require(
            board.at("actors").front().at(shortcut_column) == true,
            "A Board owner with a payable neighboring material lost its Action shortcut."
        );
        static_cast<void>(control(
            *engine,
            skb2::Control::publication_consume,
            {{"throughSequence", baseline.at("readSequence")},
             {"viewRevision", baseline.at("viewRevision")},
             {"resetRevision", baseline.at("resetRevision")},
             {"navigationSequence", nullptr}}
        ));
        const auto ui = [&](skb2::Command op, const char *field, const Fixture &value) {
            return command(
                *engine,
                op,
                {{"origin", {{"kind", "detail"}, {"watchId", 1}}},
                 {"ownerItemId", owner.at("id")},
                 {"ownerIdentity",
                  {{"itemUid", owner.at("itemUid")}, {"location", owner.at("location")}}},
                 {field, value}}
            );
        };
        require(
            !ui(skb2::Command::ui_production_start, "productionUid", 40).at("failed"),
            "The selected Line could not start from the player control."
        );
        require(
            query(*engine, skb2::Query::publication_context).at("hasBoardFacts") == true,
            "Retained Board facts must request the previously published actor identities."
        );
        const auto started = publication(*engine, board).at("view");
        const auto &line = started.at("detail").at("lines").front();
        const auto job = line.at("work").at("jobId");
        const auto &hints = started.at("hints");
        require(
            line.at("controls").at("canCancel") == true &&
                line.at("inputs").front().at("paid") == true &&
                hints[0].at("kind") == "production-started" &&
                hints[0].at("ownerItemId") == owner.at("id") &&
                hints[1].at("kind") == "material-consumed",
            "Starting a Line lost its paid controls or ordered start and material hints."
        );
        require(
            !ui(skb2::Command::ui_production_cancel_job, "jobId", job).at("failed"),
            "The player could not cancel the exact displayed Job."
        );
        const auto cancelled = publication(*engine, started.at("board")).at("view");
        require(
            cancelled.at("detail").at("lines").front().at("work").at("status") == "idle" &&
                cancelled.at("hints").back().at("event") == "job:aborted" &&
                cancelled.at("board").at("actors").size() == board.at("actors").size() - 1 &&
                cancelled.at("board").at("actors").front().at(shortcut_column) == true,
            "Cancel must return to idle, report an abort and retain paid material consumption."
        );

        require(
            !command(
                 *engine,
                 skb2::Command::production_start,
                 {{"origin", {{"kind", "tool"}}},
                  {"ownerItemId", owner.at("id")},
                  {"productionUid", 40}}
            )
                 .at("failed"),
            "The tool path could not start the same Line after cancellation."
        );
        const auto paid = snapshot(*engine).at("state").at("jobs");
        require(
            paid.size() == 1 && paid.front().at("id") != job &&
                !ui(skb2::Command::ui_production_cancel_job, "jobId", job).at("failed") &&
                snapshot(*engine).at("state").at("jobs") == paid,
            "A stale Stop request cancelled the replacement Job."
        );
        require(
            !command(*engine, skb2::Command::simulation_advance, {{"steps", 1}}).at("failed"),
            "The second paid Job did not advance."
        );
        const auto idle = publication(*engine).at("view");
        require(
            idle.at("board").at("actors").front().at(shortcut_column) == false &&
                idle.at("detail").at("lines").front().at("work").at("status") == "idle",
            "An idle Action still advertised a start after consuming both neighbors."
        );
    }

    void query_and_terminal_lifetimes() {
        auto engine = create(authored());
        require(!command(*engine, skb2::Command::game_start).at("failed"), "Native UI fixture did not start.");
        const auto initial = snapshot(*engine);
        const auto item = instance(initial, 1);
        select(*engine, item);
        const auto first = publication(*engine);
        const auto &view = first.at("view");
        require(
            view.at("board").at("actors").size() == 4 &&
                view.at("detail").at("target").at("kind") == "live" &&
                view.at("detail").at("lines").front().at("playReady") == true &&
                query(*engine, skb2::Query::publication_context).at("population") ==
                    Fixture{{"items", 5}, {"jobs", 0}, {"initializedSpaces", 2}},
            "Native publication/context dropped numerical Board, Detail or O(1) population facts."
        );
        const auto before = snapshot(*engine);
        const auto diagnostic = last_command(*engine);
        static_cast<void>(
            query(*engine, skb2::Query::studio_production_status, {{"ownerItemId", item.at("id")}})
        );
        const auto other = instance(initial, 3).at("id");
        const auto filtered = instance(initial, 2).at("id");
        const auto instances = query(
                                   *engine,
                                   skb2::Query::studio_instances,
                                   {{"itemIds", Fixture::array({900, other, item.at("id"), other, 800, filtered, 900})},
                                    {"itemUids", Fixture::array({1, 3})}}
        ).at("value");
        const auto &rows = instances.at("instances");
        require(
            rows.size() == 2 && rows.front().at("itemId") == item.at("id") && rows.back().at("itemId") == other &&
                rows.front().at("schedule") == item.at("schedule") &&
                instances.at("missingItemIds") == Fixture::array({900, 800}),
            "Filtered instances lost World order, timer phase or distinct missing IDs in request order."
        );
        static_cast<void>(query(
            *engine,
            skb2::Query::studio_inspect_state,
            {{"focus", {{"kind", "item"}, {"itemId", item.at("id")}}}}
        ));
        static_cast<void>(query(*engine, skb2::Query::checkpoint_validate, {{"checkpoint", before}}));
        static_cast<void>(query(*engine, skb2::Query::studio_board_text));
        require(
            snapshot(*engine) == before && last_command(*engine) == diagnostic,
            "Queries changed checkpoint, RNG, cursor, sequence or the previous command witness."
        );
        const auto consume = [&](const Fixture &frame) {
            return control(
                *engine,
                skb2::Control::publication_consume,
                {{"throughSequence", frame.at("readSequence")},
                 {"viewRevision", frame.at("viewRevision")},
                 {"resetRevision", frame.at("resetRevision")},
                 {"navigationSequence", nullptr}}
            );
        };
        require(
            consume(first).at("pending") == false,
            "An acknowledged empty publication caused an endless pending publication."
        );
        static_cast<void>(control(*engine, skb2::Control::publication_reset, Fixture::object()));
        require(
            consume(first).at("pending") == true,
            "An older receipt consumed a newer reset generation."
        );
        static_cast<void>(consume(publication(*engine)));
        require(
            !command(
                 *engine,
                 skb2::Command::ui_item_activate,
                 {{"origin", {{"kind", "board"}, {"boardEpoch", 0}}}, {"item", reference(item)}}
            ).at("failed"),
            "Public activation rejected a live Action."
        );
        require(
            publication(*engine).at("view").at("detail").contains("activeJob"),
            "Native Detail did not publish paid work."
        );
        require(
            !command(*engine, skb2::Command::simulation_advance, {{"steps", 1}}).at("failed"),
            "Native view scenario did not complete its paid Job."
        );
        const auto completed = publication(*engine);
        require(
            completed.at("view").at("detail").at("materialUid") == 201 &&
                completed.at("view").at("detail").at("counters").front().at("value") == 1,
            "Native material alternatives or terminal Counter values diverged from canonical "
            "Conditions."
        );
        require(
            !command(
                 *engine,
                 skb2::Command::ui_cheat_remove_item,
                 {{"origin", {{"kind", "board"}, {"boardEpoch", 0}}}, {"item", reference(item)}}
            ).at("failed"),
            "Public removal rejected an unchanged semantic source."
        );
        const auto removed_at = snapshot(*engine).at("sequence");
        static_cast<void>(command(*engine, skb2::Command::game_acknowledge_entry));
        static_cast<void>(command(*engine, skb2::Command::simulation_advance, {{"steps", 1}}));
        const auto retained = publication(*engine).at("view").at("detail");
        require(
            retained.at("target").at("kind") == "removed" &&
                retained.at("target").at("removedAtSequence") == removed_at &&
                retained.at("counters").front().at("value") == 1,
            "A later command cleared or reconstructed the selected terminal Detail capture."
        );
    }

    void preview_and_failed_execute_cleanup() {
        auto engine = create(authored());
        static_cast<void>(command(*engine, skb2::Command::game_start));
        const auto state = snapshot(*engine);
        const auto source = instance(state, 3), receiver = instance(state, 2);
        require(
            !command(
                 *engine,
                 skb2::Command::ui_interaction_start,
                 {{"interactionId", 7},
                  {"origin", {{"kind", "board"}, {"boardEpoch", 0}}},
                  {"source", reference(source)}}
            ).at("failed"),
            "Native interaction failed to acquire its source hold."
        );
        static_cast<void>(control(
            *engine,
            skb2::Control::interaction_target,
            {{"interactionId", 7}, {"targetRevision", 1}, {"target", target(receiver)}}
        ));
        const auto held = snapshot(*engine);
        const auto before_reply = last_command(*engine);
        const auto frame = publication(*engine);
        Fixture candidates = Fixture::array();
        for (const auto &item : state.at("state").at("items"))
            if (item.at("itemUid") == 2 &&
                item.at("location").at("space") == source.at("location").at("space"))
                candidates.push_back(item.at("id"));
        require(
            frame.at("view").at("interaction").at("preview") == std::to_underlying(DropKind::interaction) &&
                frame.at("view").at("interaction").at("assistance").at("candidateItemIds") ==
                    candidates &&
                candidates.size() == 2 && snapshot(*engine) == held &&
                last_command(*engine) == before_reply,
            "Preview executed an Outcome, released its matching hold or burned identities/RNG."
        );
        const auto failed = command(
            *engine,
            skb2::Command::ui_interaction_execute,
            {{"kind", "active"}, {"interactionId", 7}, {"target", target(receiver)}}
        );
        const auto released = snapshot(*engine);
        require(
            failed.at("failed") == true &&
                failed.at("error").at(0) ==
                    static_cast<std::uint32_t>(FailureWireCode::counter_evaluation) &&
                !instance(released, 3).contains("itemHoldId") &&
                released.at("sequence").number<std::uint64_t>() ==
                    held.at("sequence").number<std::uint64_t>() + 1 &&
                released.at("random") == held.at("random") &&
                publication(*engine).at("view").at("interaction").is_null(),
            "Failed native execute lost its deciding error or did not commit exact lease cleanup."
        );
        require(
            query(*engine, skb2::Query::publication_context).at("readSequence") == released.at("sequence"),
            "Native context failed to expose the cleanup commit sequence."
        );
    }

    void admitted_origin_survives_navigation() {
        auto engine = create(authored());
        static_cast<void>(command(*engine, skb2::Command::game_start));
        auto saved = snapshot(*engine);
        const auto owner = instance(saved, 1);
        for (auto &item : saved["state"]["items"])
            if (item.at("id") == owner.at("id"))
                item["counters"]["888"] = {{"value", 2.5}, {"min", -1}};
        Identity remote = 0;
        for (const auto &room : saved.at("state").at("spaces"))
            if (room.at("activeDef") == 101)
                remote = room.at("id").number<Identity>();
        require(remote != 0, "Native navigation scenario lost its initialized destination.");
        auto restored = create(authored(), {{"kind", "restore"}, {"checkpoint", saved}});
        select(*restored, owner);
        const auto counters = publication(*restored).at("view").at("detail").at("counters");
        require(
            counters.size() == 2 && counters[0].at("uid") == 10 &&
                counters[1] == Fixture{{"uid", 888}, {"value", 2.5}, {"min", -1}},
            "Direct live Detail counter reads lost foreign membership, UID order or bounds."
        );
        const auto baseline = publication(*restored);
        static_cast<void>(control(
            *restored,
            skb2::Control::publication_consume,
            {{"throughSequence", baseline.at("readSequence")},
             {"viewRevision", baseline.at("viewRevision")},
             {"resetRevision", baseline.at("resetRevision")},
             {"navigationSequence", nullptr}}
        ));
        require(
            !command(*restored, skb2::Command::studio_show_space, {{"space", remote}}).at("failed"),
            "Selecting an initialized exact Space was rejected."
        );
        const auto navigated = snapshot(*restored);
        const auto frame = publication(*restored);
        require(
            navigated.at("state").at("currentSpace") == remote &&
                navigated.at("state").at("previousSpace") == saved.at("state").at("currentSpace") &&
                navigated.at("identityCursor") == saved.at("identityCursor") &&
                navigated.at("random") == saved.at("random") &&
                frame.at("view").at("board").at("space") == remote &&
                frame.at("view").at("board").at("spaceUid") == 101 &&
                frame.at("liveCurrentSpaceChanged").at("sequence") == navigated.at("sequence"),
            "Space selection lost canonical history/publication or issued identities/entropy."
        );
        const auto missing = command(*restored, skb2::Command::studio_show_space, {{"space", last_identity}});
        require(
            missing.at("failed") == true &&
                missing.at("error") ==
                    Fixture::array({
                        std::to_underlying(FailureWireCode::space_not_found),
                        Fixture::array({std::to_underlying(FailureField::space), last_identity})
                    }) &&
                snapshot(*restored) == navigated,
            "Missing exact Space selection initialized a destination or changed canonical state."
        );
        const Fixture origin{{"kind", "board"}, {"boardEpoch", 0}};
        require(
            !command(
                 *restored,
                 skb2::Command::ui_item_activate,
                 {{"origin", origin}, {"item", reference(owner)}}
            ).at("failed"),
            "Native activation revoked a once-admitted source after navigation."
        );
        require(
            !command(
                 *restored,
                 skb2::Command::ui_cheat_remove_item,
                 {{"origin", origin}, {"item", reference(owner)}}
            ).at("failed"),
            "Native public delete rechecked retired current Space after common origin admission."
        );
    }

    void initial_board_and_explicit_rebuild_notices() {
        enum class Destination { new_inventory, missing_global, existing_global };
        for (const auto target : {Destination::new_inventory,
                                  Destination::missing_global,
                                  Destination::existing_global}) {
            auto config = authored();
            if (target != Destination::existing_global)
                config["start"]["initialSpaceUids"] = Fixture::array({100});
            auto &recipe = config["items"]["1"]["production"]["lines"][0];
            recipe["runtimeMs"] = 0;
            const bool named_reset = target != Destination::new_inventory;
            Fixture destination{{"type", named_reset ? "space" : "inventory"}, {"spaceUid", 101}};
            Fixture effects = Fixture::array({{{"type", "space"}, {"space", destination}}});
            if (named_reset)
                effects.push_back(
                    {{"type", "space-reset"}, {"spaceUid", 101}, {"targetSpaceUid", 101}}
                );
            recipe["outcome"] = {{"type", "sequence"}, {"outcome", effects}};
            auto engine = create(config);
            require(
                !command(*engine, skb2::Command::game_start).at("failed"),
                "Native initial-Board notice fixture did not start."
            );
            const auto owner = instance(snapshot(*engine), 1);
            select(*engine, owner);
            const auto consume = [&](const Fixture &frame) {
                static_cast<void>(control(
                    *engine,
                    skb2::Control::publication_consume,
                    {{"throughSequence", frame.at("readSequence")},
                     {"viewRevision", frame.at("viewRevision")},
                     {"resetRevision", frame.at("resetRevision")},
                     {"navigationSequence",
                      frame.at("liveCurrentSpaceChanged").is_null()
                          ? Fixture(nullptr)
                          : frame.at("liveCurrentSpaceChanged").at("sequence")}}
                ));
            };
            const auto baseline = publication(*engine);
            consume(baseline);
            require(
                !command(
                     *engine,
                     skb2::Command::production_start,
                     {{"origin", {{"kind", "tool"}}},
                      {"ownerItemId", owner.at("id")},
                      {"productionUid", 40}}
                )
                     .at("failed"),
                "Native initial-Board notice fixture could not start its Line."
            );
            const auto paid = snapshot(*engine).at("state");
            const auto advance = command(*engine, skb2::Command::simulation_advance, {{"steps", 1}});
            require(!advance.at("failed"), "A blocked completion must still allow its Tick.");
            const auto entered = publication(*engine);
            const auto &board = entered.at("view").at("board");
            if (target == Destination::missing_global) {
                const auto state = snapshot(*engine).at("state");
                const auto &jobs = state.at("jobs");
                require(
                    state.at("spaces") == paid.at("spaces") &&
                        state.at("currentSpace") == paid.at("currentSpace") &&
                        state.at("items").size() == paid.at("items").size(),
                    "Navigation before a missing named reset must roll back its new room."
                );
                require(
                    jobs == paid.at("jobs") && jobs.size() == 1 && jobs[0].at("remainingMs") == 0,
                    "A missing named reset must retain the same ready paid Job."
                );
                require(
                    advance.at("events") == 0 && entered.at("liveCurrentSpaceChanged").is_null() &&
                        board.at("navigationNotice").is_null(),
                    "A blocked reset must publish no events, navigation cue or notice."
                );
                continue;
            }
            const auto &sequence = entered.at("readSequence");
            require(
                board.at("space") != baseline.at("view").at("board").at("space") &&
                    board.at("spaceUid") == 101 && entered.at("reset") == true &&
                    board.at("boardEpoch").number<Identity>() >
                        baseline.at("view").at("board").at("boardEpoch").number<Identity>() &&
                    entered.at("liveCurrentSpaceChanged") == Fixture{{"sequence", sequence}},
                "Navigation lost its destination Board, visual reset, epoch or live cue."
            );
            const Fixture rebuilt{{"sequence", sequence},
                                  {"reason", "rebuilt"},
                                  {"destinationSpaceUid", 101}};
            require(
                board.at("navigationNotice") == (named_reset ? rebuilt : Fixture(nullptr)),
                "Only an explicit rebuild of an existing destination should publish a notice."
            );
            if (named_reset)
                continue;
            consume(entered);
            require(
                !command(
                     *engine,
                     skb2::Command::studio_reset_space,
                     {{"space", board.at("space")}, {"spaceUid", 101}}
                )
                     .at("failed"),
                "Native notice fixture could not rebuild its existing Inventory."
            );
            const auto reset = publication(*engine);
            require(
                reset.at("view").at("board").at("navigationNotice") ==
                        Fixture{{"sequence", reset.at("readSequence")},
                                {"reason", "rebuilt"},
                                {"destinationSpaceUid", 101}} &&
                    reset.at("reset") == true &&
                    reset.at("view").at("board").at("boardEpoch").number<Identity>() >
                        board.at("boardEpoch").number<Identity>() &&
                    reset.at("liveCurrentSpaceChanged").is_null(),
                "An explicit existing-room reset lost its notice or fabricated navigation."
            );
        }
    }

    void navigation_resync_receipts() {
        const Catalog catalog{FixtureInput(authored())};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        Identity home = 0, remote = 0;
        {
            UndoScope setup(world.memory());
            home = world.initialize_space(catalog.space_slot(100), 0);
            remote = world.initialize_space(catalog.space_slot(101), 0);
            world.navigate(home);
            world.settle_construction();
            setup.commit();
        }
        Presentation presentation;
        presentation.set_selection(1, 1, {}, 0, 0);
        presentation.consume(0, 1, presentation.reset_revision(), {});
        const auto navigate = [&](Identity destination, std::uint64_t sequence) {
            UndoScope command(world.memory());
            const auto previous = world.read().current_space();
            world.navigate(destination);
            world.settle_history(previous);
            world.settle_construction();
            ReceiptArena receipts;
            const std::array<std::uint32_t, 1> published{
                receipts.append<NavigationRecord>(NavigationRecord{previous, destination, 0})};
            auto delta = presentation.prepare(
                world.before(command),
                world.read(),
                receipts,
                published,
                sequence,
                0,
                100
            );
            command.commit();
            presentation.committed(std::move(delta));
        };
        navigate(remote, 1);
        require(
            presentation.navigation() == 1,
            "A normal visual reset incorrectly silenced its live navigation cue."
        );
        // Posting A already consumes its cue before the renderer can reject it.
        presentation.consume(1, 1, presentation.reset_revision(), 1);
        navigate(home, 2);
        const auto stamp = world.read().mutation_stamp(), cursor = issuer.cursor();
        presentation.reset();
        require(!presentation.navigation(), "A resync snapshot was not silent.");
        presentation.consume(2, 1, presentation.reset_revision(), {});
        require(
            presentation.pending() && presentation.navigation() == 2,
            "Resync of posted A discarded newer unpublished navigation B."
        );
        presentation.consume(2, 1, presentation.reset_revision(), 2);
        require(
            !presentation.pending() && !presentation.navigation() &&
                world.read().mutation_stamp() == stamp && issuer.cursor() == cursor,
            "Navigation B replayed after consumption or presentation controls mutated the World."
        );
    }
} // namespace

void run_game_view_tests() {
    production_control_keeps_exact_job_and_projected_work();
    query_and_terminal_lifetimes();
    preview_and_failed_execute_cleanup();
    admitted_origin_survives_navigation();
    navigation_resync_receipts();
    initial_board_and_explicit_rebuild_notices();
}
