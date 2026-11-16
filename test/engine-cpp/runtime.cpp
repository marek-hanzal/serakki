#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/assert_valid.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "game_start/service/start.hpp"
#include "item_placement/service/read_geometry.hpp"
#include "numeric_fixture.hpp"
#include <algorithm>
#include <array>
#include <stdexcept>
namespace {
using namespace serakki;
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}
void occupancy_snapshot_lineage() {
    auto engine = numeric_fixture::started();
    auto state = engine->snapshot().state;
    const auto &config = state.config();
    const auto occupied = [&](const RuntimeState &read, RuntimeId space, Position position) {
        const auto board = read.board_occupancy(space, config);
        require(board.has_value(), "Expected an available occupancy view");
        return (board->rows[static_cast<std::size_t>(position.y)] &
                (std::uint64_t{1} << position.x)) != 0;
    };
    require(occupied(state, 1, {1, 0}) && !occupied(state, 10, {2, 2}),
            "Initial occupancy did not cover exact initialized Boards");
    require(!is_free_cell(state, 1, {1, 0}) && is_free_cell(state, 1, {1, 0}, state.item(1).id) &&
                is_free_cell(state, 1, {100, 100}),
            "Prepared placement changed ordinary, excluded-ID or outside-geometry presence");
    const auto parent = state;
    const auto parent_world = write_state(parent, config);
    auto peer = state.item(1);
    peer.x = 2;
    peer.y = 1;
    state.write_item(state.item_handle(1), peer);
    require(!occupied(state, 1, {1, 0}) && occupied(state, 1, {2, 1}) &&
                occupied(parent, 1, {1, 0}) && !occupied(parent, 1, {2, 1}) &&
                is_free_cell(state, 1, {1, 0}) && !is_free_cell(parent, 1, {1, 0}) &&
                write_state(parent, config) == parent_world,
            "Moving a child rewrote occupancy or canonical values in its pinned parent");
    auto actor = state.item(0);
    actor.revision = 100;
    actor.hold_id = 200;
    actor.item_uid = {3};
    const auto payload_work = state.board_occupancy_diagnostics().bit_updates;
    state.write_item(state.item_handle(0), actor);
    const auto receipt_index = state.item(0).counters.begin;
    auto receipt = state.counters.at(receipt_index);
    receipt.state.value = *CounterNumber::from_number(4);
    state.counters.set(receipt_index, receipt);
    require(occupied(state, 1, {0, 0}) &&
                state.board_occupancy_diagnostics().bit_updates == payload_work,
            "Known UID, hold, revision or Counter payload rewrote occupancy");
    RuntimeItem born;
    born.id = 1000;
    born.revision = 1001;
    born.item_uid = {2};
    born.space = 1;
    born.x = born.y = 4;
    static_cast<void>(state.append_item(born));
    require(occupied(state, 1, {4, 4}), "Spawn did not set its occupancy bit");
    state.retire_item(state.item_count() - 1);
    require(!occupied(state, 1, {4, 4}), "Retirement left an occupied cell");
    peer.space = 10;
    peer.x = peer.y = 2;
    state.write_item(state.item_handle(1), peer);
    require(!occupied(state, 1, {2, 1}) && occupied(state, 10, {2, 2}) &&
                !occupied(parent, 10, {2, 2}) && state.board_occupancy_diagnostics().builds == 2,
            "Cross-Space movement rebuilt masks or altered a retained destination");
    auto moved_back = peer;
    moved_back.space = 1;
    moved_back.x = 1;
    moved_back.y = 0;
    auto discarded = state;
    discarded.write_item(discarded.item_handle(1), moved_back);
    require(occupied(discarded, 1, {1, 0}) && occupied(state, 10, {2, 2}) &&
                !occupied(state, 1, {1, 0}),
            "A discarded occupancy branch changed the parent's placement");

    std::weak_ptr<RuntimeMemory> lease;
    std::optional<RuntimeState> retained;
    {
        auto temporary = numeric_fixture::started();
        auto snapshot = temporary->snapshot();
        require(snapshot.state.board_occupancy(1, snapshot.state.config()).has_value(),
                "Lease scenario could not build occupancy");
        lease = snapshot.state.memory();
        retained.emplace(std::move(snapshot.state));
    }
    require(!lease.expired() && retained->board_occupancy(1, retained->config()).has_value(),
            "Occupancy lost its allocator or Config after session retirement");
    retained.reset();
    require(lease.expired(), "Retired occupancy retained its memory owner");
}
void outer_publication() {
    auto memory = std::make_shared<RuntimeMemory>();
    auto config = std::make_shared<GameConfig>(numeric_fixture::config(), memory);
    RuntimeIdAllocator identity;
    Runtime runtime(from_config(config, memory), 0, {1, 2, 3, 4}, memory);
    runtime.transact(*config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
        start_game(draft, *config, identity);
    });
    const auto original = runtime.state();
    const auto words = runtime.random_words();
    require(runtime.sequence() == 1 && identity.cursor() == 10 && original.spaces.at(0).id == 1 &&
                original.item(0).id == 2 && original.item(0).revision == 3 &&
                original.spaces.at(1).id == 10,
            "Startup must allocate row then ITEM+REV in authored order");
    runtime.transact(*config, [](const RuntimeState &, RuntimeDraft &, SeededRandom &random) {
        static_cast<void>(random.next_f64());
    });
    require(runtime.sequence() == 2 && runtime.random_words() != words,
            "Accepted draw-only write did not publish RNG");
    runtime.transact(*config, [](const RuntimeState &, RuntimeDraft &, SeededRandom &) {});
    require(runtime.sequence() == 2 && runtime.events().size() == 0,
            "No-draw no-op advanced sequence or reused events");
    require(runtime.state().prepare_board_population(*config),
            "Published population did not prepare");
    const auto parent_population = runtime.state().board_population_diagnostics();
    require(runtime.state().board_occupancy(1, *config).has_value(),
            "Published occupancy did not prepare");
    const auto parent_occupancy = runtime.state().board_occupancy_diagnostics();
    const auto before = write_state(runtime.state(), *config);
    const auto random_before = runtime.random_words();
    bool failed = false;
    try {
        runtime.transact(*config,
                         [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &random) {
                             static_cast<void>(identity.issue());
                             static_cast<void>(random.next_f64());
                             RuntimeItem temporary;
                             temporary.id = 100;
                             temporary.revision = 101;
                             temporary.item_uid = {2};
                             temporary.space = draft.state.current_space;
                             static_cast<void>(draft.state.append_item(temporary));
                             require(draft.state.prepare_board_population(*config),
                                     "Rejected candidate population did not rebuild");
                             draft.state.retire_item(draft.state.item_count() - 1);
                             draft.state.entry_seen = true;
                             draft.touch();
                             throw EngineError(ErrorCode::invalid_runtime, "Late failure.");
                         });
    } catch (const EngineError &) {
        failed = true;
    }
    require(failed && runtime.sequence() == 2 && runtime.random_words() == random_before &&
                write_state(runtime.state(), *config) == before && identity.cursor() == 11,
            "Failed outer write must roll world/RNG/sequence back while preserving issued cursor");
    require(runtime.state().board_occupancy_diagnostics().builds == parent_occupancy.builds &&
                runtime.state().board_occupancy_diagnostics().invalidations ==
                    parent_occupancy.invalidations,
            "Rejected outer work leaked occupancy metadata into its canonical parent");
    require(original.item(0).revision == 3, "Published successor mutated retained snapshot");
    // Reused execution storage cannot become a proof about unchanged Item
    // payload: receipt stores are independent canonical writers.
    failed = false;
    try {
        runtime.transact(*config, [](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            const auto index = draft.state.item(0).counters.begin;
            auto receipt = draft.state.counters.at(index);
            receipt.state.min = receipt.state.max;
            draft.state.counters.set(index, receipt);
        });
    } catch (const EngineError &error) {
        failed = error.tag() == DomainTag::runtime_invalid;
    }
    require(failed && runtime.sequence() == 2 && write_state(runtime.state(), *config) == before,
            "Receipt-only invalid candidate escaped full validation or altered its parent");
    runtime.transact(*config, [](const RuntimeState &, RuntimeDraft &, SeededRandom &) {});
    require(runtime.sequence() == 2, "Rejected scratch contents poisoned the next valid no-op");
    failed = false;
    try {
        runtime.transact(*config, [](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            auto item = draft.state.item(0);
            item.x = 255;
            draft.state.write_item(draft.state.item_handle(0), item);
        });
    } catch (const EngineError &error) {
        failed =
            error.tag() == DomainTag::runtime_invalid &&
            error.data().at("result").at("issues").at(0).at("location").at("position").at("x") ==
                255;
    }
    require(failed && write_state(runtime.state(), *config) == before,
            "Raw native byte positions bypassed geometry admission or changed the parent");

    RuntimeValidationScratch scratch(memory);
    assert_valid(runtime.state(), *config, scratch);
    const auto warmed = memory->requests();
    const auto capacity = scratch.capacity_bytes();
    for (std::size_t i = 0; i < 8; ++i)
        assert_valid(runtime.state(), *config, scratch);
    require(capacity > 0 && scratch.capacity_bytes() == capacity &&
                memory->requests().allocations == warmed.allocations &&
                memory->requests().allocated_bytes == warmed.allocated_bytes,
            "Repeated full valid checks did not reuse their scalar validation tables");

    auto invalid_predecessor = runtime.state();
    const auto counter_index = invalid_predecessor.item(0).counters.begin;
    const auto valid_receipt = invalid_predecessor.counters.at(counter_index);
    auto invalid_receipt = valid_receipt;
    invalid_receipt.state.min = invalid_receipt.state.max;
    invalid_predecessor.counters.set(counter_index, invalid_receipt);
    Runtime native_callback(std::move(invalid_predecessor), 0, {1, 2, 3, 4}, memory);
    native_callback.transact(*config,
                             [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                                 draft.state.counters.set(counter_index, valid_receipt);
                             });
    failed = false;
    try {
        native_callback.transact(*config,
                                 [](const RuntimeState &, RuntimeDraft &, SeededRandom &) {});
    } catch (const EngineError &error) {
        failed = error.tag() == DomainTag::runtime_invalid;
    }
    require(failed && native_callback.sequence() == 0,
            "Successful unpublished repair was incorrectly reused as predecessor admission");

    auto scheduled_source = numeric_fixture::config();
    scheduled_source["items"]["1"]["interval"] = numeric_fixture::Json::parse(
        R"([{"uid":400,"intervalMs":100,"type":"sequence","outcome":[]}])");
    auto scheduled_engine = numeric_fixture::started(scheduled_source);
    auto scheduled = scheduled_engine->snapshot();
    const auto &scheduled_config = scheduled.state.config();
    Runtime retiring(scheduled.state, scheduled.sequence, scheduled.random,
                     scheduled.state.memory());
    failed = false;
    try {
        retiring.transact(scheduled_config,
                          [](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                              const auto index = draft.state.item(0).schedule.begin;
                              auto receipt = draft.state.schedules.at(index);
                              receipt.remaining_ms = 0;
                              draft.state.schedules.set(index, receipt);
                          });
    } catch (const EngineError &error) {
        failed = error.tag() == DomainTag::runtime_invalid;
    }
    require(failed && retiring.sequence() == scheduled.sequence,
            "Surviving invalid phase was accepted after scratch reuse");
    retiring.transact(scheduled_config,
                      [](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                          const auto index = draft.state.item(0).schedule.begin;
                          auto receipt = draft.state.schedules.at(index);
                          receipt.remaining_ms = 0;
                          draft.state.schedules.set(index, receipt);
                          draft.state.retire_item(0);
                          draft.touch();
                      });
    require(!retiring.state().find_item(2) && scheduled.state.find_item(2),
            "Validation moved before final retirement or mutated the retained predecessor");

    const auto survivor = runtime.state().board_population_diagnostics();
    require(survivor.built && survivor.builds == parent_population.builds &&
                survivor.ordinals == parent_population.ordinals,
            "Rejected child changed published membership metadata or diagnostic work");
}
void numeric_slot_retirement() {
    auto source = numeric_fixture::config();
    source["items"]["1"]["interval"] = numeric_fixture::Json::parse(
        R"([{"uid":700,"intervalMs":10000,"type":"sequence","outcome":[]}])");
    auto engine = numeric_fixture::started(source);
    auto state = engine->snapshot().state;
    const auto handle = state.find_item(2);
    if (!handle)
        throw std::runtime_error("Numeric slot fixture is missing");
    constexpr RuntimeId remote = UINT64_C(9007199254740900);
    RuntimeItem alias;
    alias.id = 4; // Native candidates preserve occurrence order even for duplicate IDs.
    alias.revision = 100;
    alias.item_uid = {3};
    alias.space = remote;
    static_cast<void>(state.append_item(alias));
    alias.space = 1;
    const auto local_alias = state.append_item(alias);
    alias.id = 101;
    alias.space = remote;
    static_cast<void>(state.append_item(alias));
    state.spaces.push_back({remote, 0, {102}, {102}});
    const auto local = state.board_ordinals(1, state.config());
    const std::array<std::uint32_t, 5> expected_local{0, 1, 2, 3, 5};
    const auto distant = state.board_ordinals(remote, state.config());
    const std::array<std::uint32_t, 2> expected_remote{4, 6};
    require(local && std::ranges::equal(*local, expected_local) && distant &&
                std::ranges::equal(*distant, expected_remote),
            "Board directory lost canonical aliases or sized sparse safe53 IDs as addresses");
    const auto retained = state;
    {
        // Stable bulk compaction must agree with the existing single-retirement
        // path even for aliases across Boards and interleaved surviving handles.
        require(state.board_occupancy(1, state.config()).has_value() &&
                    state.board_occupancy(remote, state.config()).has_value(),
                "Bulk retirement setup did not prepare occupancy");
        auto bulk = state, serial = state, by_identity = state;
        require(by_identity.retire_item_identity(2) == 1 &&
                    by_identity.retire_item_identity(4) == 3 &&
                    by_identity.retire_item_identity(99999) == 0,
                "Identity retirement lost a singleton or left raw ID aliases alive");
        std::pmr::unordered_set<RuntimeId> discarded(state.memory().get());
        discarded.insert({2, 4});
        const std::array removed{state.item_handle(0), state.item_handle(1), state.item_handle(4),
                                 state.item_handle(5)};
        for (std::size_t ordinal = 0; ordinal < serial.item_count();) {
            if (discarded.contains(serial.item(ordinal).id))
                serial.retire_item(ordinal);
            else
                ++ordinal;
        }
        require(bulk.retire_items(discarded) == removed.size() && bulk.item_count() == 3 &&
                    !bulk.board_population_diagnostics().built,
                "Bulk retirement lost aliases or retained shifted membership");
        const std::array<RuntimeId, 3> survivors{6, 8, 101};
        for (std::size_t ordinal = 0; ordinal < survivors.size(); ++ordinal)
            require(bulk.item(ordinal).id == survivors[ordinal] &&
                        bulk.item_handle(ordinal) == serial.item_handle(ordinal) &&
                        bulk.find_item(survivors[ordinal]) == serial.find_item(survivors[ordinal]),
                    "Bulk compaction changed survivor order or physical lookup");
        require(write_state(by_identity, by_identity.config()) ==
                        write_state(serial, serial.config()) &&
                    write_state(state, state.config()) == write_state(retained, retained.config()),
                "ID-directed retirement changed canonical values or a retained predecessor");
        require(bulk.counters.live_size() == serial.counters.live_size() &&
                    bulk.schedules.live_size() == serial.schedules.live_size() &&
                    bulk.schedules.live_size() == 0 && state.item_count() == 7 &&
                    state.counter(state.item(0), {10}) && state.item(0).schedule.count == 1,
                "Bulk release changed retained receipts or leaked schedule ranges");
        const auto local_mask = bulk.board_occupancy(1, bulk.config());
        const auto remote_mask = bulk.board_occupancy(remote, bulk.config());
        require(local_mask && remote_mask && (local_mask->rows[0] & 1U) == 0 &&
                    (remote_mask->rows[0] & 1U) != 0 && state.find_item(2) == handle,
                "Bulk retirement left stale occupancy or mutated the predecessor");
        for (std::size_t index = 0; index < removed.size(); ++index) {
            bool stale = false;
            try {
                static_cast<void>(bulk.item(removed[index]));
            } catch (const std::logic_error &) {
                stale = true;
            }
            RuntimeItem fresh;
            fresh.id = 300 + index;
            fresh.revision = 500 + index;
            fresh.item_uid = {2};
            fresh.space = 1;
            fresh.x = static_cast<std::uint8_t>(index);
            fresh.y = 4;
            const auto actual = bulk.append_item(fresh), expected = serial.append_item(fresh);
            require(by_identity.append_item(fresh) == expected,
                    "ID-directed retirement changed LIFO physical slot reuse");
            const auto old = removed[removed.size() - index - 1];
            require(stale && actual == expected && actual.slot == old.slot &&
                        actual.generation != old.generation && bulk.find_item(fresh.id) == actual,
                    "Bulk retirement changed free-slot order or admitted a stale generation");
        }
    }
    const auto built = state.board_population_diagnostics();
    auto live = state.item(local_alias);
    live.item_uid = {2};
    live.hold_id = 200;
    live.revision = 201;
    live.x = 4;
    state.write_item(local_alias, live);
    require(state.board_population_diagnostics().built &&
                state.board_population_diagnostics().builds == built.builds &&
                state.item(local_alias).item_uid.value == 2 &&
                retained.item(local_alias).item_uid.value == 3,
            "Same-Board payload writes rebuilt membership or read stale snapshot payload");
    live.space = remote;
    state.write_item(local_alias, live);
    require(!state.board_population_diagnostics().built,
            "Cross-Board write retained stale population");
    const auto shifted = state.board_ordinals(remote, state.config());
    const std::array<std::uint32_t, 3> expected_shifted{4, 5, 6};
    require(shifted && std::ranges::equal(*shifted, expected_shifted) &&
                retained.board_population_diagnostics().builds == built.builds,
            "Child rebuild mutated a retained parent's metadata");
    auto incompatible = std::make_shared<GameConfig>(numeric_fixture::config(), state.memory());
    require(!state.board_ordinals(1, *incompatible),
            "Same-shaped foreign Config reused membership admission proof");
    state.retire_item(0);
    require(!state.board_population_diagnostics().built,
            "Retirement retained globally shifted ordinals");
    RuntimeItem replacement;
    replacement.id = 11;
    replacement.revision = 12;
    replacement.item_uid = {2};
    replacement.space = 1;
    const auto reused = state.append_item(replacement);
    require(reused.slot == handle->slot && reused.generation != handle->generation &&
                state.find_item(11) == reused && !state.find_item(2),
            "Numeric lookup did not follow physical slot retirement/reuse");
    bool stale = false;
    try {
        static_cast<void>(state.item(*handle));
    } catch (const std::logic_error &) {
        stale = true;
    }
    require(stale && retained.find_item(2) == handle && retained.item(*handle).id == 2,
            "Reused slot admitted stale handle or changed retained lookup pages");
    const auto reused_board = state.board_ordinals(1, state.config());
    const std::array<std::uint32_t, 4> expected_reused{0, 1, 2, 6};
    require(reused_board && std::ranges::equal(*reused_board, expected_reused),
            "Reused physical slot was confused with its appended canonical ordinal");
    state.retire_item(4); // Middle occurrence, then tail, then head on the other Board.
    state.retire_item(state.item_count() - 1);
    state.retire_item(3);
    const auto remaining = state.board_ordinals(remote, state.config());
    require(remaining && remaining->size() == 1 && remaining->front() == 3 &&
                retained.item_count() == 7,
            "Middle/tail/head retirement did not preserve other canonical occurrences");
    auto malformed = retained;
    auto missing = malformed.item(local_alias);
    missing.item_uid = {999999};
    malformed.write_item(local_alias, missing);
    require(!malformed.board_ordinals(1, malformed.config()) &&
                malformed.board_population_diagnostics().fallbacks == 1,
            "Unknown definition retained a stale membership proof");
    {
        auto incomplete = retained;
        auto invalid = incomplete.item(local_alias);
        invalid.id = 0;
        incomplete.write_item(local_alias, invalid);
        require(incomplete.find_item(2) == handle && !incomplete.item_lookup_prepared(),
                "Incomplete suffix changed prefix lookup or acquired a complete ID table");
        bool failed = false;
        try {
            static_cast<void>(incomplete.retire_item_identity(2));
        } catch (const std::logic_error &) {
            failed = true;
        }
        require(failed && retained.item(*handle).id == 2 && retained.item_count() == 7,
                "Incomplete identity retirement hid a late failure or mutated its predecessor");
    }
    std::weak_ptr<RuntimeMemory> last_memory;
    std::optional<RuntimeState> last_state;
    {
        auto private_memory = std::make_shared<RuntimeMemory>();
        last_memory = private_memory;
        auto private_config =
            std::make_shared<GameConfig>(numeric_fixture::config(), private_memory);
        RuntimeState private_state(private_memory, private_config);
        RuntimeItem only;
        only.id = 1;
        only.revision = 2;
        only.item_uid = {2};
        only.space = remote;
        static_cast<void>(private_state.append_item(only));
        require(private_state.prepare_board_population(*private_config),
                "Private lease setup failed");
        last_state.emplace(private_state);
    }
    require(!last_memory.expired() && last_state->item(0).space == remote,
            "Shared population lost its last RuntimeMemory lease");
    last_state.reset();
    require(last_memory.expired(), "Population retained a memory lease after every State retired");
}
void grouped_newborns_and_blocked_draws() {
    auto source = numeric_fixture::config();
    auto no_queries = numeric_fixture::started(source);
    const auto cold_state = no_queries->snapshot().state;
    require(is_free_cell(cold_state, 1, {4, 4}) &&
                cold_state.board_population_diagnostics().build_attempts == 0 &&
                !cold_state.board_occupancy_diagnostics().built,
            "Cold placement primed unrelated Board metadata");
    static_cast<void>(numeric_fixture::apply(*no_queries, "simulation.advance", {{"steps", 2}}));
    const auto no_query_work = no_queries->snapshot().state.board_population_diagnostics();
    require(no_query_work.build_attempts == 0 && no_query_work.preflight_rows == 0,
            "No-query Config acquired unconditional population work");
    auto body_source = source;
    body_source["items"]["1"]["conditions"].push_back(numeric_fixture::Json::parse(
        R"({"uid":310,"root":{"type":"range","min":1,"query":{"selector":{"type":"item","itemUid":2},"distance":"any"}}})"));
    body_source["items"]["1"]["interval"] = numeric_fixture::Json::parse(
        R"([{"uid":410,"intervalMs":100,"type":"sequence","outcome":[{"type":"counter","counterUid":10,"delta":-1,"available":310}]}])");
    auto body = numeric_fixture::started(body_source);
    static_cast<void>(numeric_fixture::apply(*body, "simulation.advance", {{"steps", 2}}));
    const auto body_state = body->snapshot().state;
    const auto *body_counter = body_state.counter(body_state.item(0), {10});
    require(body_counter && body_counter->value.number() == 3 &&
                body_state.board_population_diagnostics().builds == 1,
            "Two body-only pulse queries rebuilt short-lived facts instead of the live producer");
    body_source["items"]["1"]["interval"][0]["available"] = 300;
    body_source["items"]["1"]["conditions"][0]["root"]["min"] = 6;
    body_source["items"]["1"]["interval"][0]["outcome"][0]["type"] = "not-a-valid-outcome";
    auto guarded = numeric_fixture::started(body_source);
    const auto skipped = numeric_fixture::apply(*guarded, "simulation.advance", {{"steps", 2}});
    require(skipped.at("outcome").at("kind") == "ok" &&
                guarded->snapshot().state.board_population_diagnostics().build_attempts == 0,
            "False header performed forced population work or exposed a deferred body error");
    source["items"]["1"]["interval"] = numeric_fixture::Json::parse(
        R"([{"uid":400,"intervalMs":100,"type":"sequence","outcome":[{"type":"replace","itemUid":1}]}])");
    source["items"]["2"]["conditions"].push_back(numeric_fixture::Json::parse(
        R"({"uid":320,"root":{"type":"range","min":1,"query":{"selector":{"type":"item","itemUid":5},"distance":"any"}}})"));
    auto grouped = numeric_fixture::started(source), singles = numeric_fixture::started(source);
    require(numeric_fixture::apply(*grouped, "simulation.advance", {{"steps", 0}}).at("sequence") ==
                1,
            "step(0) must be accepted no-op");
    require(numeric_fixture::apply(*grouped, "simulation.advance", {{"steps", 2}})
                    .at("outcome")
                    .at("kind") == "ok",
            "Grouped advance failed");
    static_cast<void>(numeric_fixture::apply(*singles, "simulation.advance", {{"steps", 1}}));
    static_cast<void>(numeric_fixture::apply(*singles, "simulation.advance", {{"steps", 1}}));
    const auto a = grouped->snapshot(), b = singles->snapshot();
    require(a.sequence == 2 && b.sequence == 3 && a.identity_cursor == b.identity_cursor &&
                a.random == b.random &&
                write_state(a.state, a.state.config()) == write_state(b.state, b.state.config()),
            "Grouped fixed steps must re-freeze newborn eligibility at each inner step");
    require(a.state.board_population_diagnostics().build_attempts == 0 &&
                b.state.board_population_diagnostics().build_attempts == 0,
            "Unrelated Config query must not prime unconditional Replace facts");
    source = numeric_fixture::config();
    source["items"]["4"]["production"]["lines"][0]["input"] = numeric_fixture::Json::array();
    source["items"]["4"]["production"]["lines"][0]["outcome"] = numeric_fixture::Json::parse(
        R"({"type":"roll","roll":[{"chance":0.5,"outcome":[{"type":"item","subject":"item","itemUid":3,"quantity":{"min":1,"max":1}}]}]})");
    for (std::uint64_t y = 0; y < 5; ++y)
        for (std::uint64_t x = 0; x < 5; ++x) {
            if ((y == 0 && (x == 0 || x == 1)) || (x == 3 && (y == 2 || y == 3)))
                continue;
            source["spaces"][0]["board"].push_back({{"x", x}, {"y", y}, {"itemUid", 5}});
        }
    auto blocked = numeric_fixture::started(source);
    const auto start = blocked->snapshot();
    const auto owner = start.state.item(2).id;
    const auto paid = numeric_fixture::apply(
        *blocked, "production.start",
        {{"origin", {{"kind", "tool"}}}, {"ownerItemId", owner}, {"productionUid", 600}});
    require(paid.at("outcome").at("kind") == "ok", "Input-free paid Job must start");
    static_cast<void>(numeric_fixture::apply(*blocked, "simulation.advance", {{"steps", 1}}));
    const auto after = blocked->snapshot();
    SeededRandom expected(start.random);
    static_cast<void>(expected.next_f64());
    require(after.state.jobs.size() == 1 && after.state.jobs.at(0).remaining_ms == 0 &&
                after.random == expected.words(),
            "Expected blocked output must keep paid Job and consume shared RNG when Tick commits");
}
} // namespace
void run_runtime_tests() {
    occupancy_snapshot_lineage();
    outer_publication();
    numeric_slot_retirement();
    grouped_newborns_and_blocked_draws();
}
