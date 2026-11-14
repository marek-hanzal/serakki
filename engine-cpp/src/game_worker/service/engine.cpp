#include "game_worker/service/engine.hpp"

#include "game_cheat/service/remove_item.hpp"
#include "game_cheat/service/spawn_item.hpp"
#include "game_event/service/write_event.hpp"
#include "game_json/service/json_output.hpp"
#include "game_persistence/service/read_state.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_runtime/error/engine_error.hpp"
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
#include "runtime_record/fn/record_order.hpp"
#include "space/service/reset_space.hpp"

#include <algorithm>
#include <cmath>
#include <exception>
#include <numeric>
#include <optional>
#include <string_view>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
[[noreturn]] void invalid(const char *message) {
    throw EngineError(ErrorCode::invalid_message, message);
}
void object(const Json &source, std::initializer_list<std::string_view> fields) {
    if (!source.is_object())
        invalid("Operations and payloads must be objects.");
    for (const auto &[key, value] : source.items()) {
        static_cast<void>(value);
        if (std::ranges::find(fields, key) == fields.end())
            invalid("Message contains an unknown field.");
    }
}
const Json &field(const Json &source, std::string_view name) {
    const auto found = source.find(name);
    if (found == source.end())
        invalid("Message is missing a required field.");
    return *found;
}
std::string_view text(const Json &value) {
    if (!value.is_string())
        invalid("Message identity must be a string.");
    return value.get_ref<const std::string &>();
}
bool boolean(const Json &value) {
    if (!value.is_boolean())
        invalid("Message flag must be boolean.");
    return value.get<bool>();
}
double number(const Json &value) {
    if (!value.is_number())
        invalid("Message scalar must be a number.");
    return value.get<double>();
}
std::uint64_t integer(const Json &value) {
    const auto scalar = number(value);
    if (!std::isfinite(scalar) || scalar < 0 || scalar > 9'007'199'254'740'991.0 ||
        std::floor(scalar) != scalar)
        invalid("Message integer must be safe and nonnegative.");
    return static_cast<std::uint64_t>(scalar);
}
BoardLocation location(const Json &source, const std::shared_ptr<RuntimeMemory> &memory) {
    object(source, {"space", "position"});
    const auto &position = field(source, "position");
    object(position, {"x", "y"});
    return {IdentityText(text(field(source, "space")), memory),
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
    } catch (const Json::exception &error) {
        throw EngineError(ErrorCode::invalid_message, error.what());
    }
    order_records(value, memory);
    return value;
}
std::pmr::vector<IdentityText> identities(std::string_view source,
                                          const std::shared_ptr<RuntimeMemory> &memory) {
    const auto value = captured_json(source, memory.get());
    if (!value.is_array())
        invalid("Recorded identities must be an array of strings.");
    std::pmr::vector<IdentityText> result(memory.get());
    result.reserve(value.size());
    for (const auto &token : value)
        result.emplace_back(text(token), memory);
    return result;
}
void admit_replay(const IdentityReplayReceipt &receipt) {
    if (receipt.status == IdentityReplayStatus::matched)
        return;
    throw EngineError::domain(
        DomainTag::identity_replay,
        {{"reason", receipt.status == IdentityReplayStatus::unused ? "unused" : "exhausted"},
         {"consumed", receipt.consumed},
         {"provided", receipt.provided}},
        "Independent replay did not consume exactly the invocation's identity entropy.");
}
Json hydrated_runtime(const RuntimeState &state, const GameConfig &config) {
    auto value = write_state(state, config);
    value["items"] = Json::array();
    for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal)
        value["items"].push_back(write_runtime_item(state.item(ordinal), state, config));
    return value;
}
Json void_value() { return {{"kind", "void"}}; }
Json result_value(Json value) { return {{"kind", "value"}, {"value", std::move(value)}}; }

} // namespace

Engine::Engine(std::shared_ptr<RuntimeMemory> memory, std::shared_ptr<SymbolTable> symbols,
               std::shared_ptr<const GameConfig> config, std::unique_ptr<RuntimeIdentity> identity,
               RuntimeState state, std::uint64_t sequence, std::string_view seed,
               bool cheats_enabled, bool independent_start,
               std::optional<IdentityReplayReceipt> bootstrap, ProfileLevel level,
               std::size_t trace_capacity)
    : memory_(std::move(memory)), symbols_(std::move(symbols)), config_(std::move(config)),
      identity_(std::move(identity)), profile_(memory_, level, trace_capacity),
      conditions_(*config_, memory_, &profile_), materials_(memory_.get()), moves_(memory_.get()),
      runtime_(std::move(state), sequence, seed, memory_, &profile_), empty_events_(memory_),
      cheats_enabled_(cheats_enabled), independent_start_(independent_start),
      bootstrap_(bootstrap) {}

std::unique_ptr<Engine> Engine::from_bootstrap_json(std::string_view source, ProfileLevel level,
                                                    std::size_t trace_capacity) {
    auto memory = std::make_shared<RuntimeMemory>();
    auto value = captured_json(source, memory.get());
    object(value,
           {"checkpoint", "preferences", "config", "revisions", "seed", "identityNamespace"});
    const auto &preferences = field(value, "preferences");
    object(preferences, {"simpleMode", "cheats"});
    static_cast<void>(boolean(field(preferences, "simpleMode")));
    const auto cheats_enabled = boolean(field(preferences, "cheats"));
    const auto seed = text(field(value, "seed"));
    const auto identity_namespace = text(field(value, "identityNamespace"));
    auto symbols = std::make_shared<SymbolTable>(memory);
    auto config = std::make_shared<GameConfig>(field(value, "config"), symbols, memory);
    auto checkpoint = read_checkpoint(field(value, "checkpoint"), field(value, "revisions"),
                                      *config, memory, symbols);
    auto identity = std::make_unique<RuntimeIdentity>(identity_namespace, memory);
    return std::unique_ptr<Engine>(new Engine(
        memory, symbols, std::move(config), std::move(identity), std::move(checkpoint.state),
        checkpoint.sequence, seed, cheats_enabled, false, {}, level, trace_capacity));
}

std::unique_ptr<Engine> Engine::from_session_json(std::string_view source,
                                                  std::string_view identities_json,
                                                  ProfileLevel level, std::size_t trace_capacity) {
    auto memory = std::make_shared<RuntimeMemory>();
    auto value = captured_json(source, memory.get());
    object(value, {"preferences", "config", "initial", "seed", "identityNamespace"});
    const auto &preferences = field(value, "preferences");
    object(preferences, {"simpleMode", "cheats"});
    static_cast<void>(boolean(field(preferences, "simpleMode")));
    const auto cheats_enabled = boolean(field(preferences, "cheats"));
    const auto seed = text(field(value, "seed"));
    const auto identity_namespace = text(field(value, "identityNamespace"));
    const auto &initial = field(value, "initial");
    const auto kind = text(field(initial, "kind"));
    const bool restore = kind == "restore";
    if (kind == "new")
        object(initial, {"kind"});
    else if (restore) {
        object(initial, {"kind", "state"});
        static_cast<void>(field(initial, "state"));
    } else
        invalid("Session initial kind is unknown.");
    auto symbols = std::make_shared<SymbolTable>(memory);
    auto config = std::make_shared<GameConfig>(field(value, "config"), symbols, memory);
    auto identity = std::make_unique<RuntimeIdentity>(identity_namespace, memory);
    const auto tape = identities(identities_json, memory);
    identity->begin_replay(tape);
    std::optional<RuntimeState> state;
    std::exception_ptr rejected;
    try {
        if (restore)
            state.emplace(read_state(field(initial, "state"), *config, *identity, memory, symbols));
        else
            state.emplace(from_config(*config, memory, symbols));
    } catch (const EngineError &) {
        rejected = std::current_exception();
    }
    const auto receipt = identity->finish_replay();
    admit_replay(receipt);
    if (rejected)
        std::rethrow_exception(rejected);
    return std::unique_ptr<Engine>(
        new Engine(memory, symbols, std::move(config), std::move(identity), std::move(*state), 0,
                   seed, cheats_enabled, true, receipt, level, trace_capacity));
}

std::pmr::vector<IdentityText> Engine::read_identities(std::string_view source) const {
    return identities(source, memory_);
}

AppliedResult Engine::response(std::uint64_t before, Json outcome,
                               std::optional<IdentityReplayReceipt> replay) const {
    Json metadata;
    if (replay) {
        metadata = {{"revisions", Json::object()}, {"itemHolds", Json::object()}};
        for (std::size_t ordinal = 0; ordinal < runtime_.state().item_count(); ++ordinal) {
            const auto &item = runtime_.state().item(ordinal);
            metadata["revisions"][std::string(item.id.text())] = item.revision.text();
            if (item.hold_id.present())
                metadata["itemHolds"][std::string(item.id.text())] = item.hold_id.text();
        }
    }
    return {config_,
            {runtime_.sequence(), runtime_.state()},
            before == runtime_.sequence() ? empty_events_ : runtime_.events(),
            std::move(outcome),
            replay,
            std::move(metadata)};
}

void Engine::record_failure(const EngineError &error) {
    if (error.code() == ErrorCode::unsupported_operation ||
        error.tag() == DomainTag::identity_replay)
        coverage_lost_ = true;
}

AppliedResult Engine::take_bootstrap() {
    if (!bootstrap_ || runtime_.sequence() != 0)
        throw EngineError(ErrorCode::unsupported_operation,
                          "Independent initialization has no unconsumed receipt at sequence zero.");
    const auto receipt = std::exchange(bootstrap_, std::nullopt);
    return response(0, {{"kind", "ok"}, {"result", void_value()}}, receipt);
}
AppliedResult Engine::apply(std::string_view source) {
    const auto before = runtime_.sequence();
    try {
        return response(before, {{"kind", "ok"}, {"result", run(source)}});
    } catch (const EngineError &error) {
        record_failure(error);
        return response(before, {{"kind", "error"}, {"error", error.wire()}});
    }
}
AppliedResult Engine::apply_recorded(std::string_view source, std::span<const IdentityText> tape) {
    const auto before = runtime_;
    identity_->begin_replay(tape);
    Json outcome;
    try {
        outcome = {{"kind", "ok"}, {"result", run(source)}};
    } catch (const EngineError &error) {
        record_failure(error);
        outcome = {{"kind", "error"}, {"error", error.wire()}};
    }
    const auto receipt = identity_->finish_replay();
    try {
        admit_replay(receipt);
    } catch (const EngineError &error) {
        runtime_ = before;
        record_failure(error);
        outcome = {{"kind", "error"}, {"error", error.wire()}};
    }
    return response(before.sequence(), std::move(outcome), receipt);
}

Json Engine::run(std::string_view source) {
    if (coverage_lost_)
        throw EngineError(ErrorCode::unsupported_operation,
                          "Continuous parity ended at an unsupported operation; open a new "
                          "checkpoint explicitly.");
    const auto request = captured_json(source, memory_.get());
    object(request, {"op", "payload"});
    return dispatch(text(field(request, "op")), field(request, "payload"));
}
void Engine::admit_origin(const Json &origin) const {
    if (!identity_->replay_active() && origin != Json{{"kind", "tool"}})
        throw EngineError(ErrorCode::unsupported_operation,
                          "Only recorded origins or exact tool dispatch are admitted.");
}

Json Engine::dispatch(std::string_view operation, const Json &payload) {
    const bool recorded = identity_->replay_active();
    Json result;
    if (operation == "session.preferences") {
        object(payload, {"simpleMode", "cheats"});
        static_cast<void>(boolean(field(payload, "simpleMode")));
        cheats_enabled_ = boolean(field(payload, "cheats"));
        runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            if (cheats_enabled_ && !draft.state.cheats_ever_enabled) {
                draft.state.cheats_ever_enabled = true;
                draft.touch();
            }
        });
        result = recorded ? void_value() : Json::object();
    } else if (operation == "game.acknowledgeEntry") {
        object(payload, {});
        const auto changed = runtime_.transact(
            *config_, [](const RuntimeState &before, RuntimeDraft &draft, SeededRandom &) {
                if (!before.entry_seen) {
                    draft.state.entry_seen = true;
                    draft.touch();
                }
                return !before.entry_seen;
            });
        result = recorded ? result_value(changed) : Json{{"changed", changed}};
    } else if (operation == "cheat.setSpeedUp") {
        object(payload, {"enabled"});
        const auto enabled = boolean(field(payload, "enabled"));
        const auto value = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                if (draft.state.speed_up_gameplay != enabled) {
                    draft.state.speed_up_gameplay = enabled;
                    draft.touch();
                }
                return write_cheats_state(draft.state);
            });
        result = recorded ? result_value(value) : value;
    } else if (operation == "cheat.setWorldTime") {
        object(payload, {"time"});
        const auto minutes = number(field(payload, "time"));
        runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            if (!cheats_enabled_)
                throw EngineError::domain(DomainTag::cheat_mode_disabled, Json::object(),
                                          "World time assignment requires Cheat mode.");
            const auto value = GameTime::from_minutes(minutes);
            if (!value)
                throw EngineError(ErrorCode::invalid_runtime,
                                  "World time is outside its admitted range.");
            if (draft.state.time != *value) {
                draft.state.time = *value;
                draft.touch();
            }
        });
        result = recorded ? void_value() : Json{{"time", minutes}};
    } else if (operation == "production.start" || operation == "item.activate") {
        if (operation == "production.start")
            object(payload, {"origin", "ownerItemId", "productionUid"});
        else
            object(payload, {"origin", "item"});
        const auto &origin = field(payload, "origin");
        std::string_view owner_name, production_name;
        std::optional<BoardItemReference> activation;
        if (operation == "production.start") {
            owner_name = text(field(payload, "ownerItemId"));
            production_name = text(field(payload, "productionUid"));
        } else {
            const auto reference = read_item_reference(field(payload, "item"), *config_, memory_);
            const auto *semantic = std::get_if<BoardItemReference>(&reference);
            if (!semantic)
                invalid("Action activation requires a semantic reference.");
            activation = *semantic;
        }
        admit_origin(origin);
        const auto job = runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft,
                                                         SeededRandom &) {
            if (operation == "production.start") {
                auto started =
                    start_line(draft, IdentityText(owner_name, memory_), production_name, *config_,
                               *identity_, conditions_, materials_, nullptr, &profile_);
                if (!started)
                    throw line_start_error(std::move(started.error()), *config_, memory_);
                return *started;
            }
            auto started = start_action(draft, *activation, *config_, *identity_, conditions_,
                                        materials_, &profile_);
            if (!started)
                throw line_start_error(std::move(started.error()), *config_, memory_);
            return *started;
        });
        result = recorded ? result_value(write_runtime_job(job, *config_))
                 : operation == "item.activate"
                     ? Json("accepted")
                     : Json{{"jobId", job.id.text()},
                            {"ownerItemId", job.owner_item_id.text()},
                            {"productionUid", config_->symbols().text(job.production_uid)}};
    } else if (operation == "production.cancelJob") {
        object(payload, {"origin", "ownerItemId", "jobId"});
        const auto &origin = field(payload, "origin");
        const auto owner_name = text(field(payload, "ownerItemId"));
        const auto job_name = text(field(payload, "jobId"));
        admit_origin(origin);
        const auto cancelled = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                auto value = cancel_job(draft, IdentityText(owner_name, memory_),
                                        IdentityText(job_name, memory_));
                if (!value)
                    throw outcome_error(std::move(value.error()), *config_, memory_);
                return *value;
            });
        result = recorded ? result_value(cancelled) : Json{{"cancelled", cancelled}};
    } else if (operation == "cheat.spawnItem") {
        object(payload, {"itemUid", "origin"});
        const auto item_name = text(field(payload, "itemUid"));
        std::optional<BoardLocation> origin;
        if (const auto found = payload.find("origin"); found != payload.end() && !found->is_null())
            origin = location(*found, memory_);
        const auto item = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                return spawn_cheat_item(draft, item_name, origin, cheats_enabled_, *config_,
                                        *identity_);
            });
        result = recorded ? result_value({{"spawn", Json::array({write_runtime_item(
                                                        item, runtime_.state(), *config_)})}})
                          : Json{{"itemId", item.id.text()},
                                 {"itemUid", config_->symbols().text(item.item_uid)},
                                 {"revision", item.revision.text()},
                                 {"location", write_location(item.location())}};
    } else if (operation == "cheat.removeItem") {
        object(payload, {"origin", "item"});
        const auto &origin = field(payload, "origin");
        const auto &requested_item = field(payload, "item");
        std::string_view origin_kind;
        if (origin.is_object()) {
            const auto kind = origin.find("kind");
            if (kind != origin.end() && kind->is_string())
                origin_kind = kind->get_ref<const std::string &>();
        }
        const bool tool = origin_kind == "tool";
        const bool board = recorded && origin_kind == "board";
        if (!tool && !board)
            throw EngineError(ErrorCode::unsupported_operation,
                              "Cheat removal requires an admitted reference.");
        const auto reference = read_item_reference(requested_item, *config_, memory_);
        if ((tool && !std::holds_alternative<ExactItemReference>(reference)) ||
            (board && !std::holds_alternative<BoardItemReference>(reference)))
            invalid("Cheat removal reference does not match its admitted origin.");
        const auto removed = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                return remove_cheat_item(draft, reference, *config_, cheats_enabled_);
            });
        result = recorded ? result_value(write_terminal_item(*removed, *config_))
                          : Json{{"removed", true}};
    } else if (operation == "studio.relocateItem") {
        object(payload, {"itemId", "location"});
        const auto item_name = text(field(payload, "itemId"));
        const auto destination = location(field(payload, "location"), memory_);
        const auto owner = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                return relocate_exact(draft, IdentityText(item_name, memory_), destination,
                                      *config_, *identity_);
            });
        auto value = Json{{"itemId", owner.id.text()},
                          {"itemUid", config_->symbols().text(owner.item_uid)},
                          {"previousLocation", write_location(owner.location())},
                          {"location", write_location(destination)}};
        result = recorded ? result_value(std::move(value)) : std::move(value);
    } else if (operation == "studio.resetSpace" || (operation == "game.start" && recorded)) {
        std::string_view instance_name, definition_name;
        if (operation == "studio.resetSpace") {
            object(payload, {"space", "spaceUid"});
            instance_name = text(field(payload, "space"));
            definition_name = text(field(payload, "spaceUid"));
        } else {
            object(payload, {});
            if (!independent_start_)
                throw EngineError(ErrorCode::unsupported_operation,
                                  "Checkpoint-only engine has no independent startup.");
        }
        const auto value = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                if (operation == "game.start")
                    start_game(draft, *config_, *identity_);
                else {
                    const auto name = definition_name;
                    const auto uid = symbols_->find(name);
                    if (!uid || !config_->space(*uid))
                        throw EngineError::domain(DomainTag::space_not_found, {{"spaceUid", name}},
                                                  "Space definition is missing.");
                    auto reset = reset_space(draft, IdentityText(instance_name, memory_), *uid, {},
                                             *config_, *identity_);
                    if (!reset)
                        throw outcome_error(std::move(reset.error()), *config_, memory_);
                    draft.facts.insert(draft.facts.end(), std::make_move_iterator(reset->begin()),
                                       std::make_move_iterator(reset->end()));
                }
                return draft.state;
            });
        result = recorded ? result_value(hydrated_runtime(value, *config_))
                          : Json{{"space", field(payload, "space")},
                                 {"spaceUid", field(payload, "spaceUid")}};
    } else if (operation == "simulation.advance") {
        object(payload, {"steps"});
        const auto steps = integer(field(payload, "steps"));
        if (steps < 1 || steps > 6000)
            invalid("Explicit simulation advancement requires 1 to 6000 fixed steps.");
        runtime_.transact(
            *config_,
            [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                replay_steps(draft, steps, *config_, *identity_, conditions_, materials_, moves_,
                             &profile_, &tick_counter_);
            },
            true);
        result = recorded ? void_value() : Json{{"steps", steps}, {"simulatedMs", steps * 100}};
    } else if (operation == "interaction.hold" && recorded) {
        const auto reference = read_item_reference(payload, *config_, memory_);
        const auto *semantic = std::get_if<BoardItemReference>(&reference);
        if (!semantic)
            invalid("Hold acquisition requires a semantic reference.");
        const auto held = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                return hold_item(draft, *semantic, *identity_);
            });
        result = result_value(write_hold_result(held));
    } else if (operation == "interaction.release" && recorded) {
        object(payload, {"itemId", "holdId"});
        const ItemHold hold{IdentityText(text(field(payload, "itemId")), memory_),
                            IdentityText(text(field(payload, "holdId")), memory_)};
        runtime_.transact(*config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            static_cast<void>(release_item(draft, hold));
        });
        result = void_value();
    } else if (operation == "interaction.drop" && recorded) {
        const auto command = read_drop_command(payload, *config_, memory_);
        const auto dropped = runtime_.transact(
            *config_, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
                return drop_item(draft, command, *config_, *identity_, conditions_, materials_,
                                 moves_, &profile_, tick_counter_);
            });
        result = result_value(write_drop_result(dropped, *config_));
    } else if (operation == "internal.applyReceive" && recorded) {
        const auto command = read_apply_receive_command(payload, memory_);
        const auto interacted = runtime_.transact(
            *config_, [&](const RuntimeState &before, RuntimeDraft &draft, SeededRandom &) {
                return apply_receive(draft, before, command, *config_, *identity_, conditions_,
                                     materials_, moves_, &profile_, tick_counter_);
            });
        result = result_value(write_apply_receive_result(interacted, *config_));
    } else
        throw EngineError(ErrorCode::unsupported_operation,
                          "Native engine does not implement this operation.");
    return recorded ? result : Json{{"op", operation}, {"value", std::move(result)}};
}

void Engine::append_checkpoint(JsonOutput &output) const {
    serakki::append_checkpoint(output, {runtime_.sequence(), runtime_.state()}, *config_);
}
Json Engine::checkpoint() const {
    JsonOutput output;
    append_checkpoint(output);
    return output.captured_dom_from_wire();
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
    const auto page_copies = [](const PageCopyCounters &value) {
        return Json{{"roots", value.root_detachments},
                    {"pages", value.page_detachments},
                    {"bytes", value.copied_bytes}};
    };
    return {{"poolRequests", counters(memory_->requests())},
            {"poolUpstream", counters(memory_->upstream())},
            {"operations", std::move(operations)},
            {"records", std::move(records)},
            {"overwrittenRecords", profile_.overwritten_records()},
            {"layout",
             {{"item", sizeof(RuntimeItem)},
              {"handle", sizeof(ItemHandle)},
              {"counter", sizeof(CounterReceipt)},
              {"schedule", sizeof(ScheduleReceipt)},
              {"inventory", sizeof(InventoryBinding)},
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
            {"storage",
             {{"items", state.item_count()},
              {"slots", state.item_slot_count()},
              {"counterRows", state.counters.size()},
              {"liveCounterRows", state.counters.live_size()},
              {"scheduleRows", state.schedules.size()},
              {"liveScheduleRows", state.schedules.live_size()},
              {"inventoryRows", state.inventories.size()},
              {"liveInventoryRows", state.inventories.live_size()}}}};
}

void append_applied(JsonOutput &output, const AppliedResult &result) {
    output.raw("{\"sequence\":");
    output.unsigned_integer(result.checkpoint.sequence);
    output.raw(",\"state\":");
    append_state(output, result.checkpoint.state, *result.config);
    output.raw(",\"outcome\":");
    output.value(result.outcome);
    output.raw(",\"events\":[");
    for (std::size_t index = 0; index < result.events.size(); ++index) {
        if (index != 0)
            output.character(',');
        append_game_event(output, result.events.at(index), *result.config);
    }
    output.character(']');
    if (result.identity_replay) {
        const auto &receipt = *result.identity_replay;
        output.raw(",\"identityReplay\":{\"status\":");
        output.string(receipt.status == IdentityReplayStatus::matched  ? "matched"
                      : receipt.status == IdentityReplayStatus::unused ? "unused"
                                                                       : "exhausted");
        output.raw(",\"consumed\":");
        output.unsigned_integer(receipt.consumed);
        output.raw(",\"provided\":");
        output.unsigned_integer(receipt.provided);
        output.raw("},\"runtimeIdentity\":");
        output.value(result.runtime_identity);
    }
    output.character('}');
}
Json write_applied(const AppliedResult &result) {
    JsonOutput output;
    append_applied(output, result);
    return output.captured_dom_from_wire();
}
} // namespace serakki
