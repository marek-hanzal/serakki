#include "session/service/engine.hpp"
#include "wire/service/binary_reply.hpp"
#include <array>
#include <stdexcept>

namespace {
using namespace serakki;
using Json = nlohmann::ordered_json;
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}
Json authored() {
    return Json::parse(R"({"items":{
      "1":{"ui":"production","trigger":"action","artwork":{"materialUid":200,
        "alternatives":[{"conditionUid":30,"materialUid":201}]},
        "counters":[{"uid":10,"initial":0,"min":0,"max":10}],
        "conditions":[{"uid":30,"root":{"type":"counter","counterUid":10,"min":1}}],
        "interval":[{"uid":60,"intervalMs":1000,"type":"sequence","outcome":[]}],
        "production":{"lines":[{"uid":40,"ui":"default","runtimeMs":100,"input":[],
          "outcome":{"type":"sequence","outcome":[{"type":"counter","counterUid":10,"delta":1}]}}]}},
      "2":{"ui":"detail","trigger":"open","artwork":{"materialUid":200,"alternatives":[]}},
      "3":{"ui":"detail","trigger":"open","artwork":{"materialUid":200,"alternatives":[]},
        "interactions":[{"uid":50,"on":"apply","selector":{"type":"item","itemUid":2},
          "dragged":{"type":"sequence","outcome":[{"type":"counter","counterUid":999,"delta":1}]}}]}},
      "spaces":[{"uid":100,"width":5,"height":2,"board":[
        {"itemUid":1,"x":0,"y":0},{"itemUid":2,"x":1,"y":0},{"itemUid":3,"x":2,"y":0},
        {"itemUid":2,"x":3,"y":0}]},
        {"uid":101,"width":2,"height":2,"board":[{"itemUid":2,"x":0,"y":0}]}],
      "counters":[{"uid":10},{"uid":888}],"start":{"time":0,"currentSpaceUid":100,"initialSpaceUids":[100,101]}})");
}
std::unique_ptr<Engine> create(const Json &config,
                               const Json &initial = {{"kind", "new"},
                                                      {"random", Json::array({1, 2, 3, 4})}}) {
    return Engine::create({{"config", config},
                           {"preferences", {{"simpleMode", true}, {"cheats", true}}},
                           {"initial", initial}});
}
Json snapshot(Engine &engine) {
    WireBytes bytes;
    BinaryReplyWriter writer(bytes);
    engine.append_snapshot(writer);
    return BinaryReplyWriter::read(bytes.view());
}
Json query(Engine &engine, const char *op, const Json &payload = Json::object()) {
    WireBytes bytes;
    BinaryReplyWriter writer(bytes);
    engine.append_query({{"op", op}, {"payload", payload}}, writer);
    return BinaryReplyWriter::read(bytes.view());
}
Json command(Engine &engine, const char *op, const Json &payload = Json::object()) {
    engine.execute({{"op", op}, {"payload", payload}});
    return engine.diagnostics().at("lastCommand");
}
Json control(Engine &engine, const char *op, const Json &payload) {
    return engine.control({{"op", op}, {"payload", payload}}).at("value");
}
Json instance(const Json &state, unsigned uid) {
    for (const auto &item : state.at("state").at("items"))
        if (item.at("itemUid") == uid)
            return item;
    throw std::runtime_error("Native view scenario lost its Item.");
}
Json reference(const Json &item) {
    return {{"itemId", item.at("id")},
            {"itemUid", item.at("itemUid")},
            {"location", item.at("location")}};
}
Json target(const Json &item) {
    return {{"kind", "slot"},
            {"location", item.at("location")},
            {"occupant", {{"itemId", item.at("id")}, {"itemUid", item.at("itemUid")}}}};
}
void select(Engine &engine, const Json &item) {
    static_cast<void>(control(
        engine, "view.set",
        {{"viewRevision", 1},
         {"boardObservationRevision", 1},
         {"detail",
          {{"watchId", 1}, {"target", {{"kind", "instance"}, {"itemId", item.at("id")}}}}}}));
}
Json publication(Engine &engine, const Json &previous = nullptr) {
    return query(engine, "publication.read", {{"previousBoard", previous}});
}
void query_and_terminal_lifetimes() {
    auto engine = create(authored());
    require(!command(*engine, "game.start").at("failed"), "Native UI fixture did not start.");
    const auto initial = snapshot(*engine);
    const auto item = instance(initial, 1);
    select(*engine, item);
    const auto first = publication(*engine);
    const auto &view = first.at("view");
    require(view.at("board").at("actors").size() == 4 &&
                view.at("detail").at("target").at("kind") == "live" &&
                view.at("detail").at("lines").front().at("playReady") == true &&
                query(*engine, "publication.context").at("population") ==
                    Json{{"items", 5}, {"jobs", 0}, {"initializedSpaces", 2}},
            "Native publication/context dropped numerical Board, Detail or O(1) population facts.");
    const auto before = snapshot(*engine);
    const auto diagnostic = engine->diagnostics().at("lastCommand");
    static_cast<void>(query(*engine, "studio.productionStatus", {{"ownerItemId", item.at("id")}}));
    const auto instances =
        query(*engine, "studio.instances", {{"itemIds", Json::array({item.at("id"), 900})}})
            .at("value");
    require(
        instances.at("instances").front().at("schedule") == item.at("schedule") &&
            instances.at("missingItemIds") == Json::array({900}),
        "Direct instances reads lost exact saved timer membership/phase or requested missing IDs.");
    static_cast<void>(query(*engine, "studio.inspectState",
                            {{"focus", {{"kind", "item"}, {"itemId", item.at("id")}}}}));
    static_cast<void>(query(*engine, "checkpoint.validate", {{"checkpoint", before}}));
    static_cast<void>(query(*engine, "studio.boardText"));
    require(snapshot(*engine) == before && engine->diagnostics().at("lastCommand") == diagnostic,
            "Queries changed checkpoint, RNG, cursor, sequence or the previous command witness.");
    const auto consume = [&](const Json &frame) {
        return control(*engine, "publication.consume",
                       {{"throughSequence", frame.at("readSequence")},
                        {"viewRevision", frame.at("viewRevision")},
                        {"resetRevision", frame.at("resetRevision")},
                        {"navigationSequence", nullptr}});
    };
    require(consume(first).at("pending") == false,
            "An acknowledged empty publication caused an endless pending publication.");
    static_cast<void>(control(*engine, "publication.reset", Json::object()));
    require(consume(first).at("pending") == true,
            "An older receipt consumed a newer reset generation.");
    static_cast<void>(consume(publication(*engine)));
    require(
        !command(*engine, "ui.item.activate",
                 {{"origin", {{"kind", "board"}, {"boardEpoch", 0}}}, {"item", reference(item)}})
             .at("failed"),
        "Public activation rejected a live Action.");
    require(publication(*engine).at("view").at("detail").contains("activeJob"),
            "Native Detail did not publish paid work.");
    require(!command(*engine, "simulation.advance", {{"steps", 1}}).at("failed"),
            "Native view scenario did not complete its paid Job.");
    const auto completed = publication(*engine);
    require(completed.at("view").at("detail").at("materialUid") == 201 &&
                completed.at("view").at("detail").at("counters").front().at("value") == 1,
            "Native material alternatives or terminal Counter values diverged from canonical "
            "Conditions.");
    require(
        !command(*engine, "ui.cheat.removeItem",
                 {{"origin", {{"kind", "board"}, {"boardEpoch", 0}}}, {"item", reference(item)}})
             .at("failed"),
        "Public removal rejected an unchanged semantic source.");
    const auto removed_at = snapshot(*engine).at("sequence");
    static_cast<void>(command(*engine, "game.acknowledgeEntry"));
    static_cast<void>(command(*engine, "simulation.advance", {{"steps", 1}}));
    const auto retained = publication(*engine).at("view").at("detail");
    require(retained.at("target").at("kind") == "removed" &&
                retained.at("target").at("removedAtSequence") == removed_at &&
                retained.at("counters").front().at("value") == 1,
            "A later command cleared or reconstructed the selected terminal Detail capture.");
}
void preview_and_failed_execute_cleanup() {
    auto engine = create(authored());
    static_cast<void>(command(*engine, "game.start"));
    const auto state = snapshot(*engine);
    const auto source = instance(state, 3), receiver = instance(state, 2);
    require(!command(*engine, "ui.interaction.start",
                     {{"interactionId", 7},
                      {"origin", {{"kind", "board"}, {"boardEpoch", 0}}},
                      {"source", reference(source)}})
                 .at("failed"),
            "Native interaction failed to acquire its source hold.");
    static_cast<void>(
        control(*engine, "interaction.target",
                {{"interactionId", 7}, {"targetRevision", 1}, {"target", target(receiver)}}));
    const auto held = snapshot(*engine);
    const auto before_reply = engine->diagnostics().at("lastCommand");
    const auto frame = publication(*engine);
    Json candidates = Json::array();
    for (const auto &item : state.at("state").at("items"))
        if (item.at("itemUid") == 2 &&
            item.at("location").at("space") == source.at("location").at("space"))
            candidates.push_back(item.at("id"));
    require(frame.at("view").at("interaction").at("preview").at("kind") == "interaction" &&
                frame.at("view").at("interaction").at("assistance").at("candidateItemIds") ==
                    candidates &&
                candidates.size() == 2 && snapshot(*engine) == held &&
                engine->diagnostics().at("lastCommand") == before_reply,
            "Preview executed an Outcome, released its matching hold or burned identities/RNG.");
    const auto failed =
        command(*engine, "ui.interaction.execute",
                {{"kind", "active"}, {"interactionId", 7}, {"target", target(receiver)}});
    const auto released = snapshot(*engine);
    require(failed.at("failed") == true &&
                failed.at("error").at("code") ==
                    static_cast<std::uint32_t>(FailureWireCode::counter_evaluation) &&
                !instance(released, 3).contains("itemHoldId") &&
                released.at("sequence").get<std::uint64_t>() ==
                    held.at("sequence").get<std::uint64_t>() + 1 &&
                released.at("random") == held.at("random") &&
                publication(*engine).at("view").at("interaction").is_null(),
            "Failed native execute lost its deciding error or did not commit exact lease cleanup.");
    require(query(*engine, "publication.context").at("readSequence") == released.at("sequence"),
            "Native context failed to expose the cleanup commit sequence.");
}
void admitted_origin_survives_navigation() {
    auto engine = create(authored());
    static_cast<void>(command(*engine, "game.start"));
    auto saved = snapshot(*engine);
    const auto owner = instance(saved, 1);
    for (auto &item : saved["state"]["items"])
        if (item.at("id") == owner.at("id"))
            item["counters"]["888"] = {{"value", 2.5}, {"min", -1}};
    Identity remote = 0;
    for (const auto &room : saved.at("state").at("spaces"))
        if (room.at("activeDef") == 101)
            remote = room.at("id").get<Identity>();
    require(remote != 0, "Native navigation scenario lost its initialized destination.");
    auto restored = create(authored(), {{"kind", "restore"}, {"checkpoint", saved}});
    select(*restored, owner);
    const auto counters = publication(*restored).at("view").at("detail").at("counters");
    require(counters.size() == 2 && counters[0].at("uid") == 10 &&
                counters[1] == Json{{"uid", 888}, {"value", 2.5}, {"min", -1}},
            "Direct live Detail counter reads lost foreign membership, UID order or bounds.");
    const auto baseline = publication(*restored);
    static_cast<void>(control(*restored, "publication.consume",
                              {{"throughSequence", baseline.at("readSequence")},
                               {"viewRevision", baseline.at("viewRevision")},
                               {"resetRevision", baseline.at("resetRevision")},
                               {"navigationSequence", nullptr}}));
    require(!command(*restored, "studio.showSpace", {{"space", remote}}).at("failed"),
            "Selecting an initialized exact Space was rejected.");
    const auto navigated = snapshot(*restored);
    const auto frame = publication(*restored);
    require(navigated.at("state").at("currentSpace") == remote &&
                navigated.at("state").at("previousSpace") == saved.at("state").at("currentSpace") &&
                navigated.at("identityCursor") == saved.at("identityCursor") &&
                navigated.at("random") == saved.at("random") &&
                frame.at("view").at("board").at("space") == remote &&
                frame.at("view").at("board").at("spaceUid") == 101 &&
                frame.at("liveCurrentSpaceChanged").at("sequence") == navigated.at("sequence"),
            "Space selection lost canonical history/publication or issued identities/entropy.");
    const auto missing = command(*restored, "studio.showSpace", {{"space", last_identity}});
    require(missing.at("failed") == true &&
                missing.at("error") ==
                    Json{{"code", static_cast<std::uint32_t>(FailureWireCode::space_not_found)},
                         {"space", last_identity}} &&
                snapshot(*restored) == navigated,
            "Missing exact Space selection initialized a destination or changed canonical state.");
    const Json origin{{"kind", "board"}, {"boardEpoch", 0}};
    require(
        !command(*restored, "ui.item.activate", {{"origin", origin}, {"item", reference(owner)}})
             .at("failed"),
        "Native activation revoked a once-admitted source after navigation.");
    require(
        !command(*restored, "ui.cheat.removeItem", {{"origin", origin}, {"item", reference(owner)}})
             .at("failed"),
        "Native public delete rechecked retired current Space after common origin admission.");
}
void initial_board_and_explicit_rebuild_notices() {
    for (const bool reset_new_room : {false, true}) {
        auto config = authored();
        config["start"]["initialSpaceUids"] = Json::array({100});
        auto &recipe = config["items"]["1"]["production"]["lines"][0];
        recipe["runtimeMs"] = 0;
        Json destination{{"type", reset_new_room ? "space" : "inventory"}, {"spaceUid", 101}};
        Json effects = Json::array({{{"type", "space"}, {"space", destination}}});
        if (reset_new_room)
            effects.push_back(
                {{"type", "space-reset"}, {"spaceUid", 101}, {"targetSpaceUid", 101}});
        recipe["outcome"] = {{"type", "sequence"}, {"outcome", effects}};
        auto engine = create(config);
        require(!command(*engine, "game.start").at("failed"),
                "Native initial-Board notice fixture did not start.");
        const auto owner = instance(snapshot(*engine), 1);
        select(*engine, owner);
        const auto consume = [&](const Json &frame) {
            static_cast<void>(
                control(*engine, "publication.consume",
                        {{"throughSequence", frame.at("readSequence")},
                         {"viewRevision", frame.at("viewRevision")},
                         {"resetRevision", frame.at("resetRevision")},
                         {"navigationSequence",
                          frame.at("liveCurrentSpaceChanged").is_null()
                              ? Json(nullptr)
                              : frame.at("liveCurrentSpaceChanged").at("sequence")}}));
        };
        const auto baseline = publication(*engine);
        consume(baseline);
        require(!command(*engine, "production.start",
                         {{"origin", {{"kind", "tool"}}},
                          {"ownerItemId", owner.at("id")},
                          {"productionUid", 40}})
                        .at("failed") &&
                    !command(*engine, "simulation.advance", {{"steps", 1}}).at("failed"),
                "Native initial-Board notice fixture did not complete its ordinary Line.");
        const auto entered = publication(*engine);
        const auto &board = entered.at("view").at("board");
        const auto &sequence = entered.at("readSequence");
        require(board.at("space") != baseline.at("view").at("board").at("space") &&
                    board.at("spaceUid") == 101 && entered.at("reset") == true &&
                    entered.at("boardEpoch") > baseline.at("boardEpoch") &&
                    entered.at("liveCurrentSpaceChanged") == Json{{"sequence", sequence}},
                "First entry lost its new Board, visual reset, epoch or one live navigation cue.");
        const Json rebuilt{
            {"sequence", sequence}, {"reason", "rebuilt"}, {"destinationSpaceUid", 101}};
        require(board.at("navigationNotice") == (reset_new_room ? rebuilt : Json(nullptr)),
                "First construction invented a rebuild notice or an explicit same-command reset "
                "of the newly created Space lost its notice.");
        if (reset_new_room)
            continue;
        consume(entered);
        require(!command(*engine, "studio.resetSpace",
                         {{"space", board.at("space")}, {"spaceUid", 101}})
                     .at("failed"),
                "Native notice fixture could not rebuild its existing Inventory.");
        const auto reset = publication(*engine);
        require(reset.at("view").at("board").at("navigationNotice") ==
                        Json{{"sequence", reset.at("readSequence")},
                             {"reason", "rebuilt"},
                             {"destinationSpaceUid", 101}} &&
                    reset.at("reset") == true &&
                    reset.at("boardEpoch") > entered.at("boardEpoch") &&
                    reset.at("liveCurrentSpaceChanged").is_null(),
                "An explicit existing-room reset lost its notice or fabricated navigation.");
    }
}
void navigation_resync_receipts() {
    const Catalog catalog(authored());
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
        auto delta = presentation.prepare(world.before(command), world.read(), receipts, published,
                                          sequence, 0, 100);
        command.commit();
        presentation.committed(std::move(delta));
    };
    navigate(remote, 1);
    require(presentation.navigation() == 1,
            "A normal visual reset incorrectly silenced its live navigation cue.");
    // Posting A already consumes its cue before the renderer can reject it.
    presentation.consume(1, 1, presentation.reset_revision(), 1);
    navigate(home, 2);
    const auto stamp = world.read().mutation_stamp(), cursor = issuer.cursor();
    presentation.reset();
    require(!presentation.navigation(), "A resync snapshot was not silent.");
    presentation.consume(2, 1, presentation.reset_revision(), {});
    require(presentation.pending() && presentation.navigation() == 2,
            "Resync of posted A discarded newer unpublished navigation B.");
    presentation.consume(2, 1, presentation.reset_revision(), 2);
    require(!presentation.pending() && !presentation.navigation() &&
                world.read().mutation_stamp() == stamp && issuer.cursor() == cursor,
            "Navigation B replayed after consumption or presentation controls mutated the World.");
}
} // namespace

void run_game_view_tests() {
    query_and_terminal_lifetimes();
    preview_and_failed_execute_cleanup();
    admitted_origin_survives_navigation();
    navigation_resync_receipts();
    initial_board_and_explicit_rebuild_notices();
}
