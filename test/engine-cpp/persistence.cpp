#include "game_persistence/schema/decoded_state.hpp"
#include "game_persistence/service/read_state.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/assert_valid.hpp"
#include "game_runtime/service/force_remove_item.hpp"
#include "game_start/service/start.hpp"
#include "numeric_fixture.hpp"
#include "outcome/service/apply_drop.hpp"
#include "space/service/reset_space.hpp"
#include "space/service/resolve_space_instance.hpp"
#include <cstdio>
#include <stdexcept>
namespace {
using namespace serakki;
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}
void restore_admission() {
    auto engine = numeric_fixture::started();
    const auto before = engine->snapshot();
    auto checkpoint = write_checkpoint(before, before.state.config());
    auto input = numeric_fixture::input();
    input["initial"] = {{"kind", "restore"}, {"checkpoint", checkpoint}};
    auto restored = Engine::create(input);
    const auto after = restored->snapshot();
    require(write_checkpoint(after, after.state.config()) == checkpoint,
            "Restore must preserve all numeric checkpoint values");
    auto reject = [&](numeric_fixture::Json candidate) {
        auto invalid_input = input;
        invalid_input["initial"]["checkpoint"] = std::move(candidate);
        try {
            static_cast<void>(Engine::create(invalid_input));
            return false;
        } catch (const EngineError &) {
            return true;
        }
    };
    auto invalid = checkpoint;
    invalid["state"]["items"][0]["location"]["position"]["x"] = 256;
    require(reject(invalid), "Wide saved coordinate was narrowed before admission");
    invalid = checkpoint;
    invalid["state"]["items"][0]["revision"] = 1;
    require(reject(invalid), "Issued runtime values must be unique across roles");
    invalid = checkpoint;
    invalid["identityCursor"] = 9;
    require(reject(invalid), "Cursor below a live issued value was admitted");
    invalid = checkpoint;
    invalid["identityCursor"] = 15;
    invalid["state"]["spaces"] = numeric_fixture::Json::array(
        {{{"id", 10}, {"ownerId", 0}, {"creatingDef", 102}, {"activeDef", 102}},
         {{"id", 13}, {"ownerId", 11}, {"creatingDef", 101}, {"activeDef", 101}}});
    auto parent = checkpoint["state"]["items"][0];
    parent["id"] = 11;
    parent["revision"] = 12;
    parent["location"]["space"] = 10;
    auto child = checkpoint["state"]["items"][3];
    child["id"] = 14;
    child["revision"] = 15;
    child["location"] = {{"space", 13}, {"position", {{"x", 0}, {"y", 0}}}};
    invalid["state"]["items"] = numeric_fixture::Json::array({parent, child});
    invalid["state"]["currentSpace"] = 13;
    invalid["state"]["jobs"] = numeric_fixture::Json::array();
    require(reject(invalid),
            "Started restore without its global home must reject before later evacuation");
    invalid = checkpoint;
    invalid["random"] = numeric_fixture::Json::array({0, 0, 0, 0});
    require(reject(invalid), "All-zero restored RNG was admitted");
    invalid = checkpoint;
    invalid["state"]["spaces"][1]["creatingDef"] = 100;
    require(reject(invalid), "Repeated (owner,creatingDef) Space address was admitted");
    // Exercise the complete wide ingress owner with reused execution storage.
    // Raw coordinates and unknown references still reach the original admission
    // sites; compact byte positions are never used as the scratch key domain.
    auto wide_source = numeric_fixture::config();
    wide_source["spaces"][0]["width"] = 64;
    wide_source["spaces"][0]["height"] = 64;
    auto memory = std::make_shared<RuntimeMemory>();
    auto config = std::make_shared<GameConfig>(wide_source, memory);
    RuntimeValidationScratch scratch(memory);
    DecodedState decoded;
    decoded.current_space = 1;
    decoded.spaces.push_back({1, 0, {100}, {100}});
    for (std::size_t i = 0; i < 96; ++i) {
        DecodedItem item;
        item.value.id = 2 + i * 2;
        item.value.revision = item.value.id + 1;
        item.value.item_uid = {4};
        item.value.space = 1;
        item.position = {i % 64, i / 64};
        decoded.items.push_back(item);
    }
    for (std::size_t i = 0; i < decoded.items.size(); ++i)
        decoded.jobs.push_back({6000 + i, decoded.items[i].value.id, {600}, 100, 100});
    assert_valid(decoded, *config, scratch);
    const auto capacity = scratch.capacity_bytes();
    const auto requests = memory->requests();
    assert_valid(decoded, *config, scratch);
    require(capacity > 0 && memory->requests().allocations == requests.allocations,
            "Warm wide admission allocated per-identity validation nodes");
    const auto rejection = [&](const DecodedState &candidate, bool reuse) {
        try {
            if (reuse)
                assert_valid(candidate, *config, scratch);
            else
                assert_valid(candidate, *config);
        } catch (const EngineError &error) {
            return error.wire();
        }
        throw std::runtime_error("Malformed wide validation fixture was accepted");
    };
    auto malformed = decoded;
    malformed.items[1].value.item_uid = {999999};
    malformed.items[1].value.id = malformed.items[0].value.id;
    auto error = rejection(malformed, true);
    require(error == rejection(malformed, false) && error.at("domainTag") == "ItemNotFoundError",
            "Identity prepass exposed a duplicate before its earlier missing definition");
    malformed = decoded;
    malformed.spaces.push_back({500, malformed.items[0].value.revision, {101}, {101}});
    error = rejection(malformed, true);
    require(error == rejection(malformed, false) &&
                error.at("message") == "Inventory Space owner is missing.",
            "Revision role was accepted as an inventory Item owner");
    malformed = decoded;
    malformed.current_space = malformed.items[0].value.id;
    error = rejection(malformed, true);
    require(error == rejection(malformed, false) &&
                error.at("message") == "Current Space is not initialized.",
            "Item role was accepted as the current Space");
    malformed = decoded;
    malformed.jobs.push_back({500, 0, {600}, 100, 100});
    malformed.jobs.push_back({501, 0, {600}, 100, 100});
    const auto before_owner_capacity = scratch.capacity_bytes();
    const auto before_owner_growth = memory->requests();
    error = rejection(malformed, true);
    const auto warmed_capacity = scratch.capacity_bytes();
    const auto after_owner_growth = memory->requests();
    // The first absent owner is the 97th distinct key: rejected work can
    // legitimately grow retained scratch beyond the original 96-owner warmup.
    require(warmed_capacity > before_owner_capacity &&
                after_owner_growth.allocations == before_owner_growth.allocations + 1,
            "The 97th Job owner did not grow exactly one reusable validation table");
    require(error == rejection(malformed, false) &&
                error.at("message") == "Job owner has multiple active Jobs.",
            "Missing zero Job owners bypassed duplicate ownership admission");

    malformed = decoded;
    malformed.items.resize(5);
    malformed.jobs.resize(5);
    malformed.items[0].position = {256, 0};
    malformed.items[1].position = {9007199254740991ULL, 0};
    malformed.items[2].position = malformed.items[1].position;
    malformed.items[3].position = malformed.items[0].position;
    malformed.items[4].position = {255, 0};
    error = rejection(malformed, true);
    const auto &issues = error.at("domainData").at("result").at("issues");
    require(error == rejection(malformed, false) && issues.size() == 7 &&
                issues[4].at("type") == "location:unavailable" &&
                issues[5].at("itemIds") == numeric_fixture::Json::array({2, 8}) &&
                issues[5].at("location").at("position").at("x") == 256 &&
                issues[6].at("itemIds") == numeric_fixture::Json::array({4, 6}) &&
                issues[6].at("location").at("position").at("x") == 9007199254740991ULL,
            "Wide cell keys narrowed or conflict groups lost first-ordinal diagnostic order");
    malformed.items[0].value.space = 0;
    error = rejection(malformed, true);
    require(error == rejection(malformed, false) &&
                error.at("message") == "Item Space is not initialized.",
            "Zero Space failed inside the cell table before original Space admission");
    const auto before_reuse = memory->requests();
    assert_valid(decoded, *config, scratch);
    auto smaller = decoded;
    smaller.items.resize(1);
    smaller.jobs.resize(1);
    assert_valid(smaller, *config, scratch);
    const auto before_again = memory->requests();
    assert_valid(decoded, *config, scratch);
    require(scratch.capacity_bytes() == warmed_capacity &&
                memory->requests().allocations == before_again.allocations &&
                memory->requests().allocations == before_reuse.allocations &&
                memory->requests().allocated_bytes == before_reuse.allocated_bytes,
            "Invalid/small validation left stale keys or discarded reusable capacity");
    auto sparse = smaller;
    sparse.jobs.clear();
    sparse.spaces.push_back({9007199254740990ULL, 0, {102}, {102}});
    sparse.current_space = 9007199254740990ULL;
    sparse.items[0].value.id = 9007199254740988ULL;
    sparse.items[0].value.revision = 9007199254740989ULL;
    sparse.items[0].value.space = sparse.current_space;
    const auto before_sparse = memory->requests();
    assert_valid(sparse, *config, scratch);
    require(scratch.capacity_bytes() == warmed_capacity &&
                memory->requests().allocations == before_sparse.allocations &&
                memory->requests().allocated_bytes == before_sparse.allocated_bytes,
            "Sparse safe53 identities were treated as dense memory addresses");
    static_cast<void>(std::fprintf(
        stderr,
        "[C++] validation scratch: initial=%zu grown=%zu growthRequests=%zu growthBytes=%zu "
        "validSmallValidRequests=%zu sparseRequests=%zu\n",
        capacity, warmed_capacity, after_owner_growth.allocations - before_owner_growth.allocations,
        after_owner_growth.allocated_bytes - before_owner_growth.allocated_bytes,
        memory->requests().allocations - before_reuse.allocations,
        memory->requests().allocations - before_sparse.allocations));

    std::weak_ptr<RuntimeMemory> last_memory;
    std::unique_ptr<RuntimeValidationScratch> last_scratch;
    {
        auto private_memory = std::make_shared<RuntimeMemory>();
        last_memory = private_memory;
        auto private_config = std::make_shared<GameConfig>(wide_source, private_memory);
        last_scratch = std::make_unique<RuntimeValidationScratch>(private_memory);
        assert_valid(decoded, *private_config, *last_scratch);
    }
    require(!last_memory.expired() && last_scratch->capacity_bytes() > 0,
            "Validation vectors lost their last RuntimeMemory owner");
    last_scratch.reset();
    require(last_memory.expired(), "Retired validation scratch retained its memory owner");
}
void canonical_inventory_rows() {
    auto memory = std::make_shared<RuntimeMemory>();
    auto config = std::make_shared<GameConfig>(numeric_fixture::config(), memory);
    RuntimeIdAllocator identity;
    Runtime runtime(from_config(config, memory), 0, {1, 2, 3, 4}, memory);
    runtime.transact(*config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
        start_game(draft, *config, identity);
    });
    RuntimeId room = 0, nested = 0;
    runtime.transact(*config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
        auto resolved = resolve_space_instance(draft, {101}, 2, *config, identity);
        if (!resolved || !*resolved)
            throw std::runtime_error("Owned room creation failed");
        room = (*resolved)->space;
    });
    require(room == 11 && identity.cursor() == 14 && runtime.state().item(0).revision == 14 &&
                runtime.state().space(room)->owner_id == 2,
            "Inventory row/contents/owner revision allocation order differs");
    runtime.transact(*config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
        auto existing = resolve_space_instance(draft, {101}, 2, *config, identity);
        if (!existing || !*existing || (*existing)->space != room)
            throw std::runtime_error("Owned pair lookup failed");
        auto resolved = resolve_space_instance(draft, {101}, 12, *config, identity);
        if (!resolved || !*resolved)
            throw std::runtime_error("Nested room creation failed");
        nested = (*resolved)->space;
    });
    require(nested == 15 && identity.cursor() == 18,
            "Existing pair consumed identity or nested issuance differs");
    const auto retained = runtime.state();
    bool rejected = false;
    try {
        runtime.transact(*config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            static_cast<void>(relocate_exact(draft, 2, {nested, {1, 1}}, *config, identity));
        });
    } catch (const EngineError &) {
        rejected = true;
    }
    require(rejected && runtime.state().item(0).space == 1,
            "Inventory cycle relocation was published");
    runtime.transact(*config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
        draft.state.current_space = nested;
        draft.state.previous_space = room;
        draft.touch();
        const auto status = force_remove_item(draft, 2, std::nullopt, *config);
        if (!status)
            throw outcome_error(status.error(), *config, memory);
    });
    require(runtime.state().spaces.size() == 2 && !runtime.state().find_item(12) &&
                !runtime.state().find_item(16) && runtime.state().current_space == 1 &&
                !runtime.state().previous_space,
            "Owner retirement must remove recursive rows/contents and evacuate destroyed view");
    require(retained.space(room) && retained.find_item(12),
            "Retirement mutated retained inventory snapshot");
    runtime.transact(*config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
        const auto status = reset_space(draft, 1, {102}, 0, *config, identity);
        if (!status)
            throw outcome_error(status.error(), *config, memory);
    });
    const auto *row = runtime.state().space(1);
    require(row && row->id == 1 && row->owner_id == 0 && row->creating_def.value == 100 &&
                row->active_def.value == 102,
            "Reset must retain row identity/address while changing active definition");
}
} // namespace
void run_persistence_tests() {
    restore_admission();
    canonical_inventory_rows();
}
