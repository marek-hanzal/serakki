#include "game_worker/service/engine.hpp"
#include "engine_symbol/service/read_symbol.hpp"
#include "game_cheat/service/remove_item.hpp"
#include "game_cheat/service/spawn_item.hpp"
#include "game_event/service/write_event.hpp"
#include "game_json/service/json_output.hpp"
#include "game_persistence/service/read_state.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_start/service/start.hpp"
#include "game_tick/service/advance_runtime.hpp"
#include "item_apply_receive/service/apply_receive.hpp"
#include "item_interaction/service/drop_item.hpp"
#include "item_interaction/service/hold_item.hpp"
#include "item_interaction/service/release_item.hpp"
#include "item_location/service/write_location.hpp"
#include "outcome/service/apply_drop.hpp"
#include "production_job/service/cancel_job.hpp"
#include "production_job/service/start_action.hpp"
#include "production_job/service/start_line.hpp"
#include "runtime_id/service/read_runtime_id.hpp"
#include "runtime_record/fn/record_order.hpp"
#include "space/service/reset_space.hpp"
#include <algorithm>
#include <cmath>
#include <numeric>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
[[noreturn]] void invalid(const char *message) {
    throw EngineError(ErrorCode::invalid_message, message);
}
void object(const Json &source, std::initializer_list<std::string_view> fields) {
    if (!source.is_object())
        invalid("Message fields must be objects.");
    for (const auto &[key, value] : source.items()) {
        static_cast<void>(value);
        if (std::ranges::find(fields, key) == fields.end())
            invalid("Message contains unknown field.");
    }
}
const Json &field(const Json &source, std::string_view key) {
    const auto found = source.find(key);
    if (found == source.end())
        invalid("Message is missing a required field.");
    return *found;
}
std::string_view text(const Json &source) {
    if (!source.is_string())
        invalid("Message tag must be a string.");
    return source.get_ref<const std::string &>();
}
bool boolean(const Json &source) {
    if (!source.is_boolean())
        invalid("Message flag must be boolean.");
    return source.get<bool>();
}
double number(const Json &source) {
    if (!source.is_number())
        invalid("Message scalar must be numeric.");
    return source.get<double>();
}
std::uint64_t integer(const Json &source) {
    try {
        return read_runtime_id(source, true);
    } catch (const std::invalid_argument &) {
        invalid("Message integer is outside safe range.");
    }
}
RuntimeId id(const Json &source) {
    try {
        return read_runtime_id(source);
    } catch (const std::invalid_argument &) {
        invalid("Message identity must be positive safe integer.");
    }
}
Symbol uid(const Json &source) {
    try {
        return read_author_uid(source);
    } catch (const std::invalid_argument &) {
        invalid("Message definition UID must be positive u32.");
    }
}
BoardLocation location(const Json &source) {
    object(source, {"space", "position"});
    const auto &position = field(source, "position");
    object(position, {"x", "y"});
    return {id(field(source, "space")),
            {integer(field(position, "x")), integer(field(position, "y"))}};
}
// JS objects enumerate array-index properties numerically, then other keys in
// insertion order. Input usually comes from JSON.stringify; raw callers get the
// same ordering before domain admission observes any record.
void order_records(Json &root, std::pmr::memory_resource *memory) {
    std::pmr::vector<Json *> pending(memory);
    pending.push_back(&root);
    while (!pending.empty()) {
        auto *value = pending.back();
        pending.pop_back();
        if (value->is_object()) {
            bool sorted = true, ordinary = false;
            std::optional<std::uint32_t> previous;
            for (auto entry = value->begin(); entry != value->end(); ++entry) {
                const auto index = record_array_index(entry.key());
                if (!index)
                    ordinary = true;
                else {
                    if (ordinary || (previous && *index < *previous))
                        sorted = false;
                    previous = index;
                }
            }
            if (!sorted) {
                std::pmr::vector<std::string_view> indices(memory), rest(memory);
                for (auto entry = value->begin(); entry != value->end(); ++entry)
                    (record_array_index(entry.key()) ? indices : rest).push_back(entry.key());
                std::ranges::sort(indices, [](auto first, auto second) {
                    return *record_array_index(first) < *record_array_index(second);
                });
                Json ordered = Json::object();
                for (const auto key : indices)
                    ordered[std::string(key)] = std::move(value->at(key));
                for (const auto key : rest)
                    ordered[std::string(key)] = std::move(value->at(key));
                *value = std::move(ordered);
            }
        }
        if (value->is_structured())
            for (auto &child : *value)
                pending.push_back(&child);
    }
}
Json captured_json(std::string_view source, std::pmr::memory_resource *memory) {
    Json value;
    try {
        value = Json::parse(source);
    } catch (const Json::exception &) {
        throw EngineError(ErrorCode::invalid_message, "Input must be valid numeric JSON.");
    }
    order_records(value, memory);
    return value;
}
} // namespace
Json read_numeric_json(std::string_view source) {
    return captured_json(source, std::pmr::get_default_resource());
}
Engine::Engine(std::shared_ptr<RuntimeMemory> memory, std::shared_ptr<const GameConfig> config,
               Checkpoint checkpoint, bool cheats, ProfileLevel level, std::size_t trace_capacity)
    : memory_(std::move(memory)), config_(std::move(config)), identity_(checkpoint.identity_cursor),
      profile_(memory_, level, trace_capacity), conditions_(*config_, memory_, &profile_),
      materials_(memory_.get()), moves_(memory_.get()),
      runtime_(std::move(checkpoint.state), checkpoint.sequence, checkpoint.random, memory_,
               &profile_),
      empty_events_(memory_), cheats_enabled_(cheats) {}
std::unique_ptr<Engine> Engine::create(const Json &input) try {
    object(input, {"config", "preferences", "initial", "diagnostics"});
    const auto &preferences = field(input, "preferences");
    object(preferences, {"simpleMode", "cheats"});
    static_cast<void>(boolean(field(preferences, "simpleMode")));
    const auto cheats = boolean(field(preferences, "cheats"));
    ProfileLevel level = ProfileLevel::off;
    std::size_t trace_capacity = 0;
    if (const auto options = input.find("diagnostics"); options != input.end()) {
        object(*options, {"profile", "traceCapacity"});
        const auto name = text(field(*options, "profile"));
        if (name == "aggregate")
            level = ProfileLevel::aggregate;
        else if (name == "trace")
            level = ProfileLevel::trace;
        else if (name != "off")
            invalid("Unknown profile level.");
        if (options->contains("traceCapacity")) {
            const auto size = integer(options->at("traceCapacity"));
            if (size > std::numeric_limits<std::size_t>::max() / sizeof(ProfileRecord))
                invalid("Trace capacity exceeds native bounds.");
            trace_capacity = static_cast<std::size_t>(size);
        }
    }
    const auto &initial = field(input, "initial");
    const auto kind = text(field(initial, "kind"));
    auto memory = std::make_shared<RuntimeMemory>();
    auto config = std::make_shared<GameConfig>(field(input, "config"), memory);
    if (kind == "restore") {
        object(initial, {"kind", "checkpoint"});
        auto checkpoint = read_checkpoint(field(initial, "checkpoint"), config, memory);
        return std::unique_ptr<Engine>(
            new Engine(memory, config, std::move(checkpoint), cheats, level, trace_capacity));
    }
    if (kind != "new")
        invalid("Unknown initial world kind.");
    object(initial, {"kind", "random"});
    const auto &random = field(initial, "random");
    if (!random.is_array() || random.size() != 4)
        invalid("World random state requires four u32 words.");
    SeededRandom::Words words{};
    for (std::size_t i = 0; i < words.size(); ++i) {
        const auto word = integer(random.at(i));
        if (word > UINT32_MAX)
            invalid("Random word exceeds u32 range.");
        words[i] = static_cast<std::uint32_t>(word);
    }
    static_cast<void>(SeededRandom(words));
    return std::unique_ptr<Engine>(new Engine(
        memory, config, {0, from_config(config, memory), 0, words}, cheats, level, trace_capacity));
} catch (const Json::exception &) {
    invalid("Invalid numeric Engine input.");
} catch (const std::invalid_argument &) {
    invalid("Invalid numeric Engine input.");
}
AppliedResult Engine::response(std::uint64_t before, Json outcome) const {
    return {config_, runtime_.sequence(), identity_.cursor(),
            before == runtime_.sequence() ? empty_events_ : runtime_.events(), std::move(outcome)};
}
AppliedResult Engine::command(const Json &request) {
    const auto before = runtime_.sequence();
    try {
        object(request, {"op", "payload", "measure"});
        if (request.contains("measure"))
            static_cast<void>(boolean(request.at("measure")));
        return response(
            before, {{"kind", "ok"},
                     {"result", dispatch(text(field(request, "op")), field(request, "payload"))}});
    } catch (const EngineError &error) {
        return response(before, {{"kind", "error"}, {"error", error.wire()}});
    } catch (const Json::exception &) {
        return response(
            before,
            {{"kind", "error"},
             {"error",
              EngineError(ErrorCode::invalid_message, "Invalid numeric command shape.").wire()}});
    } catch (const std::invalid_argument &) {
        return response(
            before,
            {{"kind", "error"},
             {"error",
              EngineError(ErrorCode::invalid_message, "Invalid numeric command value.").wire()}});
    } catch (const std::overflow_error &) {
        return response(before, {{"kind", "error"},
                                 {"error", EngineError(ErrorCode::invalid_runtime,
                                                       "Runtime identity cursor exhausted.")
                                               .wire()}});
    }
}
void Engine::admit_origin(const Json &origin) const {
    object(origin, {"kind"});
    const auto kind = text(field(origin, "kind"));
    if (kind != "tool" && kind != "board")
        invalid("Command origin must be tool or board.");
}
Json Engine::dispatch(std::string_view op, const Json &payload) {
    if (op == "session.preferences") {
        object(payload, {"simpleMode", "cheats"});
        static_cast<void>(boolean(field(payload, "simpleMode")));
        const auto cheats = boolean(field(payload, "cheats"));
        runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            if (cheats && !draft.state.cheats_ever_enabled) {
                draft.state.cheats_ever_enabled = true;
                draft.touch();
            }
        });
        cheats_enabled_ = cheats;
        return nullptr;
    }
    if (op == "game.acknowledgeEntry") {
        object(payload, {});
        return runtime_.transact(
            *config_, [](const RuntimeState &before, RuntimeDraft &draft, SeededRandom &) {
                if (!before.entry_seen) {
                    draft.state.entry_seen = true;
                    draft.touch();
                }
                return !before.entry_seen;
            });
    }
    if (op == "cheat.setSpeedUp") {
        object(payload, {"enabled"});
        const auto enabled = boolean(field(payload, "enabled"));
        return runtime_.transact(*config_,
                                 [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                                     if (draft.state.speed_up_gameplay != enabled) {
                                         draft.state.speed_up_gameplay = enabled;
                                         draft.touch();
                                     }
                                     return write_cheats_state(draft.state);
                                 });
    }
    if (op == "cheat.setWorldTime") {
        object(payload, {"time"});
        const auto minutes = number(field(payload, "time"));
        runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            if (!cheats_enabled_)
                throw EngineError::domain(DomainTag::cheat_mode_disabled, Json::object(),
                                          "World time requires Cheat mode.");
            const auto time = GameTime::from_minutes(minutes);
            if (!time)
                throw EngineError(ErrorCode::invalid_runtime,
                                  "World time is outside its admitted range.");
            if (draft.state.time != *time) {
                draft.state.time = *time;
                draft.touch();
            }
        });
        return nullptr;
    }
    if (op == "production.start" || op == "item.activate") {
        const bool production = op == "production.start";
        if (production)
            object(payload, {"origin", "ownerItemId", "productionUid"});
        else
            object(payload, {"origin", "item"});
        admit_origin(field(payload, "origin"));
        RuntimeId owner = 0;
        Symbol line;
        std::optional<BoardItemReference> activation;
        if (production) {
            owner = id(field(payload, "ownerItemId"));
            line = uid(field(payload, "productionUid"));
        } else {
            const auto reference = read_item_reference(field(payload, "item"), *config_, memory_);
            const auto *semantic = std::get_if<BoardItemReference>(&reference);
            if (!semantic)
                invalid("Activation requires Board reference.");
            activation = *semantic;
        }
        const auto job = runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft,
                                                         SeededRandom &) {
            auto started = production ? start_line(draft, owner, line, *config_, identity_,
                                                   conditions_, materials_, nullptr, &profile_)
                                      : start_action(draft, activation.value(), *config_, identity_,
                                                     conditions_, materials_, &profile_);
            if (!started)
                throw line_start_error(std::move(started.error()), *config_, memory_);
            return *started;
        });
        return write_runtime_job(job, *config_);
    }
    if (op == "production.cancelJob") {
        object(payload, {"origin", "ownerItemId", "jobId"});
        admit_origin(field(payload, "origin"));
        const auto owner = id(field(payload, "ownerItemId")), job = id(field(payload, "jobId"));
        return runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                auto cancelled = cancel_job(draft, owner, job);
                if (!cancelled)
                    throw outcome_error(std::move(cancelled.error()), *config_, memory_);
                return *cancelled;
            });
    }
    if (op == "cheat.spawnItem") {
        object(payload, {"itemUid", "origin"});
        const auto item_uid = uid(field(payload, "itemUid"));
        std::optional<BoardLocation> origin;
        if (const auto found = payload.find("origin"); found != payload.end() && !found->is_null())
            origin = location(*found);
        return runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                const auto item =
                    spawn_cheat_item(draft, item_uid, origin, cheats_enabled_, *config_, identity_);
                return write_runtime_item(item, draft.state, *config_);
            });
    }
    if (op == "cheat.removeItem") {
        object(payload, {"origin", "item"});
        const auto &origin = field(payload, "origin");
        admit_origin(origin);
        const auto reference = read_item_reference(field(payload, "item"), *config_, memory_);
        if ((text(field(origin, "kind")) == "tool") !=
            std::holds_alternative<ExactItemReference>(reference))
            invalid("Removal reference does not match origin.");
        return runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                const auto item = remove_cheat_item(draft, reference, *config_, cheats_enabled_);
                return write_terminal_item(*item, *config_);
            });
    }
    if (op == "studio.relocateItem") {
        object(payload, {"itemId", "location"});
        const auto item_id = id(field(payload, "itemId"));
        const auto destination = location(field(payload, "location"));
        return runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                const auto owner = relocate_exact(draft, item_id, destination, *config_, identity_);
                return Json{{"itemId", owner.id},
                            {"itemUid", owner.item_uid.value},
                            {"previousLocation", write_location(owner.location())},
                            {"location", write_location(destination)}};
            });
    }
    if (op == "studio.resetSpace" || op == "game.start") {
        RuntimeId space = 0;
        Symbol definition;
        if (op == "game.start")
            object(payload, {});
        else {
            object(payload, {"space", "spaceUid"});
            space = id(field(payload, "space"));
            definition = uid(field(payload, "spaceUid"));
        }
        runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            if (op == "game.start")
                start_game(draft, *config_, identity_);
            else {
                auto facts = reset_space(draft, space, definition, 0, *config_, identity_);
                if (!facts)
                    throw outcome_error(std::move(facts.error()), *config_, memory_);
                draft.facts.insert(draft.facts.end(), std::make_move_iterator(facts->begin()),
                                   std::make_move_iterator(facts->end()));
            }
        });
        return nullptr;
    }
    if (op == "simulation.advance") {
        object(payload, {"steps"});
        const auto steps = integer(field(payload, "steps"));
        if (steps > 6000)
            invalid("Simulation advancement exceeds 6000 steps.");
        runtime_.transact(
            *config_,
            [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &random) {
                replay_steps(draft, steps, *config_, identity_, conditions_, materials_, moves_,
                             random, &profile_, &tick_counter_);
            },
            true);
        return nullptr;
    }
    if (op == "interaction.hold") {
        const auto reference = read_item_reference(payload, *config_, memory_);
        const auto *semantic = std::get_if<BoardItemReference>(&reference);
        if (!semantic)
            invalid("Hold requires Board reference.");
        return runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                return write_hold_result(hold_item(draft, *semantic, identity_));
            });
    }
    if (op == "interaction.release") {
        object(payload, {"itemId", "holdId"});
        const ItemHold hold{id(field(payload, "itemId")), id(field(payload, "holdId"))};
        runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            static_cast<void>(release_item(draft, hold));
        });
        return nullptr;
    }
    if (op == "interaction.drop") {
        const auto command = read_drop_command(payload, *config_, memory_);
        const auto result = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &random) {
                return drop_item(draft, command, *config_, identity_, conditions_, materials_,
                                 moves_, random, &profile_, tick_counter_);
            });
        return write_drop_result(result, *config_);
    }
    if (op == "internal.applyReceive") {
        const auto command = read_apply_receive_command(payload);
        const auto result = runtime_.transact(
            *config_, [&](const RuntimeState &before, RuntimeDraft &draft, SeededRandom &random) {
                return apply_receive(draft, before, command, *config_, identity_, conditions_,
                                     materials_, moves_, random, &profile_, tick_counter_);
            });
        return write_apply_receive_result(result, *config_);
    }
    throw EngineError(ErrorCode::unsupported_operation, "Unknown native operation.");
}
Checkpoint Engine::snapshot() const {
    return {runtime_.sequence(), runtime_.state(), identity_.cursor(), runtime_.random_words()};
}
void Engine::append_snapshot(JsonOutput &output) const {
    serakki::append_checkpoint(output, snapshot(), *config_);
}
Json Engine::diagnostics() const {
    const auto counters = [](const MemoryCounters &value) {
        return Json{{"allocations", value.allocations},
                    {"deallocations", value.deallocations},
                    {"liveBytes", value.live_bytes},
                    {"peakBytes", value.peak_bytes},
                    {"allocatedBytes", value.allocated_bytes}};
    };
    Json operations = Json::array();
    for (std::size_t index = 0; index < static_cast<std::size_t>(ProfileOperation::count);
         ++index) {
        const auto &value = profile_.operation(static_cast<ProfileOperation>(index));
        operations.push_back({{"operation", index},
                              {"calls", value.calls},
                              {"elapsedNs", value.elapsed_ns},
                              {"maximumNs", value.maximum_ns},
                              {"workUnits", value.work_units}});
    }
    Json records = Json::array();
    const auto spans = profile_.records();
    for (const auto span : {spans.first, spans.second})
        for (const auto &value : span)
            records.push_back({{"tick", value.tick},
                               {"operation", static_cast<std::uint8_t>(value.operation)},
                               {"subject", value.subject},
                               {"elapsedNs", value.elapsed_ns},
                               {"workUnits", value.work_units}});
    const auto &state = runtime_.state();
    const auto lookup = state.item_lookup_diagnostics();
    const auto board = state.board_population_diagnostics();
    const auto occupancy = state.board_occupancy_diagnostics();
    const auto page_copies = [](const PageCopyCounters &value) {
        return Json{{"roots", value.root_detachments},
                    {"pages", value.page_detachments},
                    {"bytes", value.copied_bytes}};
    };
    return {
        {"poolRequests", counters(memory_->requests())},
        {"poolUpstream", counters(memory_->upstream())},
        {"operations", std::move(operations)},
        {"records", std::move(records)},
        {"overwrittenRecords", profile_.overwritten_records()},
        {"layout",
         {{"item", sizeof(RuntimeItem)},
          {"handle", sizeof(ItemHandle)},
          {"counter", sizeof(CounterReceipt)},
          {"schedule", sizeof(ScheduleReceipt)},
          {"job", sizeof(RuntimeJob)},
          {"snapshotHeader", sizeof(RuntimeState)}}},
        {"itemLookup",
         {{"built", lookup.built},
          {"buckets", lookup.buckets},
          {"distinctIds", lookup.distinct_ids},
          {"links", lookup.links},
          {"bucketBytes", lookup.bucket_bytes},
          {"linkBytes", lookup.link_bytes},
          {"counterScope", "snapshot-local; copies inherit, other branches excluded"},
          {"queries", lookup.queries},
          {"probes", lookup.probes},
          {"fullHashCollisions", lookup.hash_collisions},
          {"chainVisits", lookup.chain_visits},
          {"builds", lookup.builds},
          {"shiftedBuckets", lookup.shifted_buckets},
          {"linearVisits", lookup.linear_visits},
          {"copyCounterScope", "current arrays since copy or growth"},
          {"bucketCopies", page_copies(lookup.bucket_copies)},
          {"linkCopies", page_copies(lookup.link_copies)}}},
        {"boardPopulation",
         {{"built", board.built},
          {"boards", board.boards},
          {"ordinals", board.ordinals},
          {"rangeBytes", board.range_bytes},
          {"ordinalBytes", board.ordinal_bytes},
          {"counterScope", "snapshot-local; copies inherit, later work in other wrappers excluded"},
          {"queries", board.queries},
          {"fallbacks", board.fallbacks},
          {"buildAttempts", board.build_attempts},
          {"builds", board.builds},
          {"preflightRows", board.preflight_rows},
          {"buildRows", board.build_rows},
          {"allocationFailures", board.allocation_failures},
          {"coldSharedBuilds", board.cold_shared_builds},
          {"coldScope",
           "successful make_shared calls, excludes implementation/control-block bytes"},
          {"buildPoolAllocations", board.pool_allocations},
          {"buildPoolAllocatedBytes", board.pool_allocated_bytes}}},
        {"boardOccupancy",
         {{"built", occupancy.built},
          {"boards", occupancy.boards},
          {"maskCapacityBytes", occupancy.mask_bytes},
          {"rowCapacityBytes", occupancy.row_bytes},
          {"directoryHeaderBytes", occupancy.directory_bytes},
          {"capacityScope",
           "current masks; row bytes are included, map/control-block overhead excluded"},
          {"counterScope", "snapshot-local; copies inherit, later work in other wrappers excluded"},
          {"queries", occupancy.queries},
          {"hits", occupancy.hits},
          {"builds", occupancy.builds},
          {"buildRows", occupancy.build_rows},
          {"bitUpdates", occupancy.bit_updates},
          {"invalidations", occupancy.invalidations},
          {"directoryCopies", occupancy.directory_copies},
          {"maskCopies", occupancy.mask_copies},
          {"fallbacks", occupancy.fallbacks},
          {"allocationFailures", occupancy.allocation_failures},
          {"poolAllocations", occupancy.pool_allocations},
          {"poolAllocatedBytes", occupancy.pool_allocated_bytes}}},
        {"storage",
         {{"items", state.item_count()},
          {"slots", state.item_slot_count()},
          {"counterRows", state.counters.size()},
          {"liveCounterRows", state.counters.live_size()},
          {"scheduleRows", state.schedules.size()},
          {"liveScheduleRows", state.schedules.live_size()}}}};
}
void append_applied(JsonOutput &output, const AppliedResult &result,
                    std::optional<double> core_ms) {
    output.raw("{\"sequence\":");
    output.unsigned_integer(result.sequence);
    output.raw(",\"identityCursor\":");
    output.unsigned_integer(result.identity_cursor);
    output.raw(",\"events\":[");
    for (std::size_t i = 0; i < result.events.size(); ++i) {
        if (i)
            output.character(',');
        append_game_event(output, result.events.at(i), *result.config);
    }
    output.raw("],\"outcome\":");
    output.value(result.outcome);
    if (core_ms) {
        output.raw(",\"coreMs\":");
        output.number(*core_ms);
    }
    output.character('}');
}
Json write_applied(const AppliedResult &result) {
    JsonOutput output;
    append_applied(output, result);
    return output.captured_dom_from_wire();
}
} // namespace serakki
