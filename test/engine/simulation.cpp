#include "simulation/service/simulation.hpp"
#include "support/wire_fixture.hpp"

#include "condition/service/conditions.hpp"
#include "game_error/error/failure.hpp"
#include "movement/service/movement.hpp"
#include "outcome/service/outcome_executor.hpp"
#include "production/service/production.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/world_encoding.hpp"

#include <cmath>
#include <stdexcept>
#include <string_view>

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
               {{"ui", "detail"},
                {"trigger", "open"},
                {"conditions", Fixture::array()},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 1000}}})},
                {"interval", Fixture::array()}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"conditions", Fixture::array()},
                {"interval", Fixture::array()}}},
              {"3",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"conditions", Fixture::array()},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 1000}}})},
                {"interval", Fixture::array()}}}}},
            {"spaces",
             Fixture::array({{{"uid", 100},
                              {"width", 6},
                              {"height", 6},
                              {"mask", Fixture::array()},
                              {"atmosphereUid", 200},
                              {"board", Fixture::array()}},
                             {{"uid", 101},
                              {"width", 2},
                              {"height", 2},
                              {"mask", Fixture::array()},
                              {"atmosphereUid", 200},
                              {"board", Fixture::array()}}})},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"groups", Fixture::array()},
            {"atmospheres",
             Fixture::array({{{"uid", 200}, {"lighting", {{"phases", Fixture::array()}}}},
                             {{"uid", 201}, {"lighting", {{"phases", Fixture::array()}}}}})},
            {"start",
             {{"time", 0}, {"currentSpaceUid", 100}, {"initialSpaceUids", Fixture::array({100})}}}};
    }

    struct Session {
        explicit Session(const Fixture &source)
            : catalog(FixtureInput(source)), conditions(catalog), planner(catalog, conditions),
              production(catalog, conditions), movement(catalog, conditions, planner),
              executor(catalog, planner, production, movement),
              simulation(catalog, conditions, planner, executor), world(catalog, issuer),
              random({1, 2, 3, 4}) {
            UndoScope setup(world.memory());
            for (const auto room : catalog.startup().initial_spaces)
                static_cast<void>(world.initialize_space(room.slot, 0));
            const auto home = world.read().find_address(0, catalog.startup().current_space.uid);
            if (!home)
                throw std::runtime_error("Simulation proof lost its initialized home.");
            world.navigate(world.read().room_id(*home));
            world.settle_construction();
            setup.commit();
        }

        void advance(std::uint64_t steps) {
            receipts.clear();
            auto candidate = random;
            try {
                UndoScope command(world.memory());
                simulation.advance(world, receipts, candidate, steps);
                world.settle_construction();
                command.commit();
                random = candidate;
            } catch (...) {
                receipts.clear();
                throw;
            }
        }

        ItemHandle item(DefinitionId definition) const {
            const auto read = world.read();
            for (auto item = read.first_item(); item.slot != no_slot; item = read.next_item(item))
                if (read.item_definition(item) == definition)
                    return item;
            throw std::runtime_error("Simulation proof lost an expected Item.");
        }

        double counter(ItemHandle item) const {
            const auto value = world.read().counter_value(item, catalog.counter_slot(10));
            if (!value)
                throw std::runtime_error("Simulation proof lost an expected Counter.");
            return value->number();
        }

        Fixture state() const {
            WireBytes bytes;
            BinaryReplyWriter writer(bytes);
            writer.begin_value();
            WorldEncoding encoding;
            encoding.state(writer, world.read());
            return read_fixture(bytes.view());
        }

        Catalog catalog;
        Conditions conditions;
        OutcomePlanner planner;
        Production production;
        Movement movement;
        OutcomeExecutor executor;
        Simulation simulation;
        IdentityIssuer issuer;
        World world;
        Random random;
        ReceiptArena receipts;
    };

    // Existing import proofs manually cross clock barriers. These scenarios protect
    // the actual scheduler's due cohorts, gate barrier and accepted-attempt entropy.
    void held_work_and_period_remainder() {
        for (const std::uint32_t copies : {1U, 4U}) {
            auto source = authored();
            source["items"]["1"]["interval"] = Fixture::array(
                {{{"uid", 30},
                  {"intervalMs", 101},
                  {"type", "sequence"},
                  {"outcome",
                   Fixture::array({{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}})}}});
            source["items"]["1"]["production"] = Fixture{
                {"lines",
                 Fixture::array(
                     {{{"uid", 40},
                       {"runtimeMs", 100},
                       {"input", Fixture::array()},
                       {"outcome",
                        {{"type", "sequence"},
                         {"outcome",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"delta", 10}}})}}}}})}};
            source["spaces"][0]["board"] = Fixture::array();
            for (std::uint32_t index = 0; index < copies; ++index)
                source["spaces"][0]["board"].push_back({{"itemUid", 1}, {"x", index}, {"y", 0}});
            Session session(source);
            const auto owner = session.item(1);
            const auto stamp = session.world.read().mutation_stamp();
            const auto cursor = session.issuer.cursor();
            const auto words = session.random.words();
            session.advance(0);
            require(session.world.read().mutation_stamp() == stamp &&
                        session.issuer.cursor() == cursor && session.random.words() == words &&
                        session.receipts.size() == 0,
                    "A zero-step simulation changed canonical time, issuance or entropy.");
            JobHandle job;
            Identity hold = 0;
            {
                UndoScope setup(session.world.memory());
                for (auto peer = session.world.read().first_item(); peer.slot != no_slot;
                     peer = session.world.read().next_item(peer)) {
                    const auto paid = session.world.create_job(
                        peer,
                        session.catalog.recipe_slot(session.catalog.item_slot(1), 40));
                    const auto token = session.world.acquire_hold(peer);
                    if (peer == owner) {
                        job = paid;
                        hold = token;
                    }
                }
                session.world.settle_construction();
                setup.commit();
            }
            session.advance(1);
            require(session.world.read().job(job).remaining_ms == 0 &&
                        session.counter(owner) == 0 &&
                        session.world.read().timer_remaining(owner, 0) == 1 &&
                        session.receipts.size() == 0,
                    "Held work did not earn credit or a nondue timer ran early.");
            session.advance(1);
            require(session.world.read().find_job(job.id) == job && session.counter(owner) == 0 &&
                        session.world.read().timer_remaining(owner, 0) == 2 &&
                        session.receipts.size() == 0,
                    "Held ready work or held timer pulse dispatched an Outcome.");
            {
                UndoScope control(session.world.memory());
                require(session.world.release_hold(session.world.read().item_id(owner), hold),
                        "Held work proof lost its exact token.");
                const auto time = Clock::admit(720);
                if (!time)
                    throw std::runtime_error("Simulation proof contains invalid game time.");
                session.world.assign_time(*time);
                require(session.world.read().timer_remaining(owner, 0) == 2,
                        "Daily-time assignment advanced the elapsed timer timeline.");
                control.commit();
            }
            session.advance(1);
            require(
                !session.world.read().find_job(job.id) && session.counter(owner) == 11 &&
                    session.world.read().timer_remaining(owner, 0) == 3 &&
                    session.random.words() == words,
                "Release caught up held pulses, repeated payment, or changed ordinary fixed-step "
                "ordering.");
        }
    }

    Fixture barrier_source() {
        auto source = authored();
        source["items"]["1"]["production"] =
            Fixture{{"lines",
                     Fixture::array({{{"uid", 40},
                                      {"runtimeMs", 100},
                                      {"input", Fixture::array()},
                                      {"outcome",
                                       {{"type", "sequence"},
                                        {"outcome", Fixture::array({{{"type", "remove"}}})}}}}})}};
        source["items"]["2"]["counters"] =
            Fixture::array({{{"uid", 10}, {"initial", 0}, {"min", 0}, {"max", 1000}}});
        source["items"]["2"]["conditions"] = Fixture::array(
            {{{"uid", 50},
              {"root",
               {{"type", "range"},
                {"min", 1},
                {"query",
                 {{"selector", {{"type", "item"}, {"itemUid", 1}}}, {"distance", "any"}}}}}}});
        source["items"]["2"]["production"] = Fixture{
            {"lines",
             Fixture::array(
                 {{{"uid", 41},
                   {"runtimeMs", 100},
                   {"runWhile", 50},
                   {"input", Fixture::array()},
                   {"outcome",
                    {{"type", "sequence"},
                     {"outcome",
                      Fixture::array(
                          {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}})}}}}})}};
        source["items"]["3"]["production"] = Fixture{
            {"lines",
             Fixture::array(
                 {{{"uid", 42},
                   {"runtimeMs", 0},
                   {"input", Fixture::array()},
                   {"outcome",
                    {{"type", "sequence"},
                     {"available", 999},
                     {"outcome",
                      Fixture::array(
                          {{{"type", "order"},
                            {"productionUid", 43},
                            {"target", {{"type", "self"}}}},
                           {{"type", "space"}, {"space", {{"type", "space"}, {"spaceUid", 101}}}},
                           {{"type", "atmosphere"}, {"atmosphereUid", 201}, {"duration", 1}},
                           {{"type", "time"}, {"time", 720}}})}}}},
                  {{"uid", 43},
                   {"runtimeMs", 0},
                   {"input", Fixture::array()},
                   {"outcome",
                    {{"type", "sequence"},
                     {"outcome",
                      Fixture::array(
                          {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}})}}}}})}};
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 0}, {"y", 0}},
                                                       {{"itemUid", 2}, {"x", 1}, {"y", 0}},
                                                       {{"itemUid", 3}, {"x", 2}, {"y", 0}}});
        return source;
    }

    void start_barrier_jobs(Session &session) {
        UndoScope setup(session.world.memory());
        for (DefinitionId definition = 1; definition <= 3; ++definition) {
            const DefinitionId recipe = definition == 1 ? 40 : definition == 2 ? 41 : 42;
            static_cast<void>(session.world.create_job(
                session.item(definition),
                session.catalog.recipe_slot(session.catalog.item_slot(definition), recipe)));
        }
        session.world.settle_construction();
        setup.commit();
    }

    void job_barrier_birth_environment_and_history() {
        const auto source = barrier_source();
        Session singles(source);
        start_barrier_jobs(singles);
        const auto second = singles.item(2);
        const auto third = singles.item(3);
        const auto home = singles.world.read().current_space();
        singles.advance(1);
        require(singles.world.read().item_count() == 2 && singles.counter(second) == 1 &&
                    singles.counter(third) == 0 && singles.world.read().job_count() == 1,
                "A completion changed another Job's frozen RunWhile decision or completed a "
                "newborn Job.");
        const auto fresh = singles.world.read().item_job(third);
        require(fresh && singles.world.read().job(*fresh).recipe == 43 &&
                    singles.world.read().job(*fresh).remaining_ms == 0,
                "Completion could not start its next already-paid zero-duration Job.");
        const auto home_room = singles.world.read().find_room(home);
        if (!home_room)
            throw std::runtime_error("Simulation proof lost its old home.");
        const auto atmosphere = singles.world.read().atmosphere(*home_room);
        require(
            atmosphere && atmosphere->transition && atmosphere->transition->elapsed == 0.0375 &&
                singles.world.read().previous_space() == home &&
                singles.world.read().current_space() != home &&
                singles.world.read().time().minutes() == 720,
            "Same-step old-Space atmosphere credit or navigation history followed assigned daily "
            "time.");
        singles.advance(1);
        require(singles.counter(third) == 1 && singles.world.read().job_count() == 0,
                "A newborn zero-duration Job did not become eligible at the next step.");
        Session grouped(source);
        start_barrier_jobs(grouped);
        grouped.advance(2);
        require(grouped.state() == singles.state() &&
                    grouped.issuer.cursor() == singles.issuer.cursor() &&
                    grouped.random.words() == singles.random.words(),
                "Grouped replay changed step-local eligibility, history, environment or issuance.");

        Session paused_ready(source);
        start_barrier_jobs(paused_ready);
        const auto guarded = paused_ready.item(2);
        const auto work = paused_ready.world.read().item_job(guarded);
        if (!work)
            throw std::runtime_error("Conditional retry proof lost its paid Job.");
        const auto guarded_job = *work;
        Identity hold = 0;
        {
            UndoScope control(paused_ready.world.memory());
            hold = paused_ready.world.acquire_hold(guarded);
            control.commit();
        }
        paused_ready.advance(1);
        require(paused_ready.world.read().job(guarded_job).remaining_ms == 0,
                "A held conditional Job did not earn its frozen runnable credit.");
        {
            UndoScope control(paused_ready.world.memory());
            require(
                paused_ready.world.release_hold(paused_ready.world.read().item_id(guarded), hold),
                "Conditional retry proof lost its exact hold.");
            control.commit();
        }
        paused_ready.advance(1);
        require(paused_ready.world.read().find_job(guarded_job.id) == guarded_job &&
                    paused_ready.counter(guarded) == 0,
                "A ready conditional Job retried after its next-step RunWhile became false.");
    }

    Fixture frontier_source(bool material_first) {
        auto source = authored();
        source["items"]["1"]["production"] =
            Fixture{{"lines",
                     Fixture::array(
                         {{{"uid", 40},
                           {"runtimeMs", 0},
                           {"input",
                            Fixture::array({{{"type", "materials"},
                                             {"quantity", 1},
                                             {"query",
                                              {{"selector", {{"type", "item"}, {"itemUid", 2}}},
                                               {"distance", "any"}}}}})},
                           {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}})}};
        source["items"]["1"]["interval"] =
            Fixture::array({{{"uid", 30},
                             {"intervalMs", 100},
                             {"type", "sequence"},
                             {"outcome",
                              Fixture::array({{{"type", "order"},
                                               {"productionUid", 40},
                                               {"target", {{"type", "self"}}}}})}}});
        source["items"]["2"]["interval"] = Fixture::array({{{"uid", 31},
                                                            {"intervalMs", 1000},
                                                            {"type", "sequence"},
                                                            {"outcome", Fixture::array()}}});
        source["spaces"][0]["board"] =
            Fixture::array({{{"itemUid", material_first ? 2 : 1}, {"x", 0}, {"y", 0}},
                            {{"itemUid", material_first ? 1 : 2}, {"x", 1}, {"y", 0}}});
        return source;
    }

    void frontier_terminal_capture_and_slot_reuse() {
        for (const bool material_first : {false, true}) {
            Session session(frontier_source(material_first));
            session.advance(1);
            bool captured = false;
            for (std::size_t index = 0; index < session.receipts.size(); ++index)
                if (const auto *removal = std::get_if<RemovalRecord>(&session.receipts.at(index))) {
                    const auto &item = session.receipts.capture(removal->capture);
                    if (item.definition != 2)
                        continue;
                    require(
                        item.schedule &&
                            item.schedule->front().remaining_ms == (material_first ? 900 : 1000),
                        "Due-only timer terminal capture lost its exact pre/post owner frontier.");
                    captured = true;
                }
            require(captured && session.world.read().item_count() == 1,
                    "Timer material payment lost its exact captured source.");
        }
        auto source = frontier_source(false);
        source["items"]["1"]["interval"][0]["outcome"].push_back(
            {{"type", "item"},
             {"subject", "item"},
             {"itemUid", 3},
             {"quantity", {{"min", 1}, {"max", 1}}}});
        source["items"]["2"]["interval"][0]["intervalMs"] = 100;
        source["items"]["3"]["interval"] = Fixture::array(
            {{{"uid", 32},
              {"intervalMs", 100},
              {"type", "sequence"},
              {"outcome",
               Fixture::array({{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}})}}});
        Session reused_before_turn(source);
        const auto retired = reused_before_turn.item(2);
        const auto retired_id = reused_before_turn.world.read().item_id(retired);
        const auto cutoff = reused_before_turn.issuer.cursor();
        reused_before_turn.advance(1);
        const auto fresh = reused_before_turn.item(3);
        require(fresh.slot == retired.slot && fresh.generation != retired.generation &&
                    !reused_before_turn.world.read().find_item(retired_id) &&
                    reused_before_turn.world.read().item_id(fresh) > cutoff &&
                    reused_before_turn.counter(fresh) == 0 &&
                    reused_before_turn.world.read().timer_remaining(fresh, 0) == 100,
                "A newborn reusing a retired pending owner's slot inherited its timer turn.");
        reused_before_turn.advance(1);
        require(reused_before_turn.counter(fresh) == 1,
                "A reused-slot newborn lost its own next-step timer agenda entry.");
    }

    Fixture blocked_source(bool missing_condition) {
        auto source = authored();
        source["spaces"][0]["width"] = 2;
        source["spaces"][0]["height"] = 2;
        source["spaces"][0]["board"] = Fixture::array({{{"itemUid", 1}, {"x", 0}, {"y", 0}},
                                                       {{"itemUid", 2}, {"x", 1}, {"y", 0}},
                                                       {{"itemUid", 3}, {"x", 0}, {"y", 1}},
                                                       {{"itemUid", 3}, {"x", 1}, {"y", 1}}});
        source["items"]["1"]["interval"] = Fixture::array(
            {{{"uid", 30},
              {"intervalMs", 100},
              {"type", "sequence"},
              {"outcome",
               Fixture::array({{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}},
                               {{"type", "item"},
                                {"subject", "item"},
                                {"itemUid", 3},
                                {"quantity", {{"min", 1}, {"max", 2}}}}})}}});
        // Empty peers keep the failed-attempt trace inside a dense timer agenda.
        source["items"]["2"]["interval"] = Fixture::array({{{"uid", 31},
                                                            {"intervalMs", 100},
                                                            {"type", "sequence"},
                                                            {"outcome", Fixture::array()}}});
        source["items"]["3"]["interval"] = Fixture::array({{{"uid", 32},
                                                            {"intervalMs", 100},
                                                            {"type", "sequence"},
                                                            {"outcome", Fixture::array()}}});
        if (missing_condition)
            source["items"]["2"]["interval"] = Fixture::array({{{"uid", 31},
                                                                {"intervalMs", 200},
                                                                {"available", 999},
                                                                {"type", "sequence"},
                                                                {"outcome", Fixture::array()}}});
        return source;
    }

    Fixture period_birth_source(bool consumed) {
        auto source = consumed ? frontier_source(false) : blocked_source(false);
        source["items"]["1"]["interval"][0]["intervalMs"] = consumed ? 200 : 100;
        source["items"]["2"]["interval"] = Fixture::array({{{"uid", 31},
                                                            {"intervalMs", 50},
                                                            {"type", "sequence"},
                                                            {"outcome", Fixture::array()}}});
        source["items"]["3"]["production"] = Fixture{
            {"lines",
             Fixture::array({{{"uid", 60},
                              {"runtimeMs", 0},
                              {"input", Fixture::array()},
                              {"outcome",
                               {{"type", "sequence"},
                                {"outcome",
                                 Fixture::array({{{"type", "item"},
                                                  {"subject", "item"},
                                                  {"itemUid", 2},
                                                  {"quantity", {{"min", 1}, {"max", 1}}}}})}}}}})}};
        if (consumed) {
            source["spaces"][0]["board"] = Fixture::array(
                {{{"itemUid", 1}, {"x", 0}, {"y", 0}}, {{"itemUid", 3}, {"x", 1}, {"y", 0}}});
        } else {
            source["spaces"][0]["width"] = 3;
            source["spaces"][0]["board"][1]["itemUid"] = 3;
            source["spaces"][0]["board"].push_back({{"itemUid", 3}, {"x", 2}, {"y", 0}});
            source["items"]["1"]["interval"][0]["outcome"][1]["quantity"] = {{"min", 2},
                                                                             {"max", 3}};
        }
        return source;
    }

    JobHandle start_period_birth(Session &session) {
        UndoScope setup(session.world.memory());
        const auto job =
            session.world.create_job(session.item(3),
                                     session.catalog.recipe_slot(session.catalog.item_slot(3), 60));
        session.world.settle_construction();
        setup.commit();
        return job;
    }

    void lateborn_period_fault() {
        Session consumed(period_birth_source(true));
        static_cast<void>(start_period_birth(consumed));
        const auto before_birth = consumed.issuer.cursor();
        consumed.advance(2);
        bool captured = false;
        for (std::size_t index = 0; index < consumed.receipts.size(); ++index)
            if (const auto *removal = std::get_if<RemovalRecord>(&consumed.receipts.at(index))) {
                const auto &item = consumed.receipts.capture(removal->capture);
                if (item.definition != 2)
                    continue;
                captured = item.id > before_birth && item.schedule &&
                           item.schedule->front().remaining_ms == 50;
            }
        require(captured && consumed.world.read().item_count() == 2,
                "An earlier owner could not retire a same-replay newborn before its period-fault "
                "turn.");

        Session failed(period_birth_source(false));
        const auto restored_job = start_period_birth(failed);
        const auto before = failed.state();
        const auto before_words = failed.random.words();
        const auto before_cursor = failed.issuer.cursor();
        bool rejected = false;
        try {
            failed.advance(2);
        } catch (const Failure &failure) {
            rejected = failure.code() == FailureCode::runtime &&
                       std::string_view(failure.what()) == "Interval phase is invalid.";
        }
        require(
            rejected && failed.state() == before && failed.random.words() == before_words &&
                failed.issuer.cursor() == before_cursor + 4 && failed.receipts.size() == 0 &&
                failed.world.read().find_job(restored_job.id) == restored_job,
            "A newborn period fault lost earlier birth/revision issuance or leaked grouped replay "
            "state.");
        {
            UndoScope cleanup(failed.world.memory());
            require(
                failed.world.erase_job(restored_job),
                "Failed grouped replay did not restore its original zero-duration spawning Job.");
            failed.world.settle_construction();
            cleanup.commit();
        }
        auto expected = failed.random;
        static_cast<void>(expected.integer(2, 3));
        static_cast<void>(expected.integer(2, 3));
        failed.advance(2);
        require(failed.random.words() == expected.words() &&
                    failed.issuer.cursor() == before_cursor + 6 && failed.receipts.size() == 0,
                "A rejected newborn retained an agenda/fault edge on the next accepted replay.");
    }

    void blocked_entropy_and_failed_replay() {
        Session accepted(blocked_source(false));
        const auto owner = accepted.item(1);
        const auto revision = accepted.world.read().revision(owner);
        const auto cursor = accepted.issuer.cursor();
        auto expected = accepted.random;
        static_cast<void>(expected.integer(1, 2));
        static_cast<void>(expected.integer(1, 2));
        accepted.advance(2);
        require(
            accepted.counter(owner) == 0 && accepted.world.read().revision(owner) == revision &&
                accepted.world.read().timer_remaining(owner, 0) == 100 &&
                accepted.issuer.cursor() == cursor + 2 &&
                accepted.random.words() == expected.words() && accepted.receipts.size() == 0,
            "Blocked timer attempts retained writes or discarded their pulse, issued IDs or RNG "
            "draws.");

        Session failed(blocked_source(true));
        const auto bad = failed.item(2);
        failed.advance(1);
        require(failed.world.read().timer_remaining(bad, 0) == 100,
                "A valid unknown Condition reference was resolved by a nondue timer.");
        Identity hold = 0;
        {
            UndoScope setup(failed.world.memory());
            hold = failed.world.acquire_hold(bad);
            setup.commit();
        }
        failed.advance(1);
        require(failed.world.read().timer_remaining(bad, 0) == 200,
                "A held due timer resolved its gate or failed to consume its pulse.");
        {
            UndoScope control(failed.world.memory());
            require(failed.world.release_hold(failed.world.read().item_id(bad), hold),
                    "Held due-gate proof lost its exact token.");
            control.commit();
        }
        const auto before = failed.state();
        const auto before_words = failed.random.words();
        const auto before_cursor = failed.issuer.cursor();
        bool rejected = false;
        try {
            failed.advance(2);
        } catch (const Failure &failure) {
            rejected = failure.tag() == FailureTag::condition &&
                       wire_failure(failure).at("conditionUid") == 999;
        }
        require(rejected && failed.state() == before && failed.random.words() == before_words &&
                    failed.issuer.cursor() == before_cursor + 2 && failed.receipts.size() == 0,
                "A due missing-Condition fault lost earlier issuance or leaked failed replay "
                "World/RNG/receipts.");
        {
            UndoScope cleanup(failed.world.memory());
            static_cast<void>(failed.world.retire_item_tree(bad));
            failed.world.settle_construction();
            cleanup.commit();
        }
        failed.advance(1);
        require(failed.random.words() != before_words,
                "Rollback or logical death left a stale agenda/fault entry on the next accepted "
                "replay.");
    }
} // namespace

void run_simulation_tests() {
    held_work_and_period_remainder();
    job_barrier_birth_environment_and_history();
    frontier_terminal_capture_and_slot_reuse();
    lateborn_period_fault();
    blocked_entropy_and_failed_replay();
}
