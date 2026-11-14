#include "game_persistence/service/read_state.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_persistence/schema/decoded_state.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/schema/runtime_check_result.hpp"
#include "game_runtime/service/assert_valid.hpp"
#include "runtime_identity/service/issue_identity.hpp"

#include <algorithm>
#include <cmath>
#include <initializer_list>
#include <limits>
#include <nlohmann/json.hpp>
#include <stdexcept>
#include <string_view>
#include <unordered_map>
#include <utility>

namespace serakki {
namespace {

constexpr std::uint64_t max_safe_integer = 9'007'199'254'740'991;

void checked_owners(const GameConfig &config, const std::shared_ptr<RuntimeMemory> &memory,
                    const std::shared_ptr<SymbolTable> &symbols) {
    if (!memory || !symbols || symbols.get() != &config.symbols())
        throw std::invalid_argument(
            "Runtime hydration requires its Config symbol and memory owners");
}

[[noreturn]] void invalid(std::string message) {
    throw EngineError(ErrorCode::invalid_runtime, std::move(message));
}
void object(const nlohmann::ordered_json &value, std::initializer_list<std::string_view> fields) {
    if (!value.is_object())
        invalid("Saved runtime fields must be objects.");
    for (const auto &[key, ignored] : value.items()) {
        static_cast<void>(ignored);
        if (std::ranges::find(fields, key) == fields.end())
            invalid("Unknown saved runtime field: " + key);
    }
}
const nlohmann::ordered_json &required(const nlohmann::ordered_json &source,
                                       std::string_view field) {
    const auto found = source.find(field);
    if (found == source.end())
        invalid("Missing saved runtime field: " + std::string(field));
    return *found;
}
void record(const nlohmann::ordered_json &source) {
    if (!source.is_object())
        invalid("Saved runtime records must be objects.");
}
void array(const nlohmann::ordered_json &source) {
    if (!source.is_array())
        invalid("Saved runtime populations must be arrays.");
}
std::string identity_string(const nlohmann::ordered_json &source) {
    if (!source.is_string())
        invalid("Runtime identities must be strings.");
    auto result = source.get<std::string>();
    if (result.empty())
        invalid("Runtime identities must not be empty.");
    return result;
}
void key_identity(std::string_view value) {
    if (value.empty())
        invalid("Runtime record identities must not be empty.");
}
bool boolean(const nlohmann::ordered_json &source) {
    if (!source.is_boolean())
        invalid("Saved runtime switches must be booleans.");
    return source.get<bool>();
}
double number(const nlohmann::ordered_json &source) {
    if (!source.is_number())
        invalid("Saved runtime numeric fields must be numbers.");
    const auto result = source.get<double>();
    if (!std::isfinite(result))
        invalid("Saved runtime numeric fields must be finite.");
    return result;
}
std::uint64_t integer(const nlohmann::ordered_json &source) {
    if (source.is_number_unsigned()) {
        const auto value = source.get<std::uint64_t>();
        if (value > max_safe_integer)
            invalid("Saved runtime integers must be safe non-negative integers.");
        return value;
    }
    const auto value = number(source);
    if (value < 0 || value > static_cast<double>(max_safe_integer) || std::floor(value) != value)
        invalid("Saved runtime integers must be safe non-negative integers.");
    return static_cast<std::uint64_t>(value);
}
CounterNumber counter_number(const nlohmann::ordered_json &source) {
    const auto value = CounterNumber::from_number(number(source));
    if (!value)
        invalid("Counter values must be finite and within the technical bound.");
    return *value;
}
CounterState counter(const nlohmann::ordered_json &source) {
    object(source, {"value", "min", "max"});
    CounterState result{counter_number(required(source, "value")), {}, {}};
    if (const auto found = source.find("min"); found != source.end())
        result.min = counter_number(*found);
    if (const auto found = source.find("max"); found != source.end())
        result.max = counter_number(*found);
    if (!result.is_valid())
        invalid("Counter state requires ordered bounds containing its value.");
    return result;
}
DecodedItem decode_item(const nlohmann::ordered_json &source, bool checkpoint) {
    if (checkpoint)
        object(source, {"id", "itemUid", "location", "counters", "inventories", "schedule",
                        "interactionSequence", "itemHoldId"});
    else
        object(source, {"id", "itemUid", "location", "counters", "inventories", "schedule",
                        "interactionSequence"});
    DecodedItem result;
    result.id = identity_string(required(source, "id"));
    result.item_uid = identity_string(required(source, "itemUid"));
    const auto &location = required(source, "location");
    object(location, {"space", "position"});
    result.space = identity_string(required(location, "space"));
    const auto &position = required(location, "position");
    object(position, {"x", "y"});
    result.position = {integer(required(position, "x")), integer(required(position, "y"))};
    if (const auto found = source.find("counters"); found != source.end()) {
        record(*found);
        result.counters.emplace();
        for (const auto &[uid, value] : found->items()) {
            key_identity(uid);
            result.counters->push_back({uid, counter(value)});
        }
    }
    if (const auto found = source.find("inventories"); found != source.end()) {
        record(*found);
        result.inventories.emplace();
        for (const auto &[uid, instance] : found->items()) {
            key_identity(uid);
            result.inventories->push_back({uid, identity_string(instance)});
        }
    }
    if (const auto found = source.find("schedule"); found != source.end()) {
        record(*found);
        result.schedule.emplace();
        for (const auto &[uid, receipt] : found->items()) {
            key_identity(uid);
            object(receipt, {"remainingMs", "pulseSequence"});
            const auto remaining = integer(required(receipt, "remainingMs"));
            if (remaining == 0)
                invalid("Saved Interval remaining time must be positive.");
            result.schedule->push_back(
                {uid, remaining, integer(required(receipt, "pulseSequence"))});
        }
    }
    if (const auto found = source.find("interactionSequence"); found != source.end())
        result.interaction_sequence = integer(*found);
    if (const auto found = source.find("itemHoldId"); found != source.end())
        result.hold_id = identity_string(*found);
    return result;
}
DecodedAtmosphere decode_atmosphere(std::string_view space, const nlohmann::ordered_json &source) {
    key_identity(space);
    object(source, {"atmosphereUid", "transition"});
    DecodedAtmosphere result{
        std::string(space), identity_string(required(source, "atmosphereUid")), {}, 0, 0};
    if (const auto found = source.find("transition"); found != source.end()) {
        object(*found, {"fromAtmosphereUid", "duration", "elapsed"});
        result.from_atmosphere_uid = identity_string(required(*found, "fromAtmosphereUid"));
        result.duration = number(required(*found, "duration"));
        result.elapsed = number(required(*found, "elapsed"));
        if (result.duration <= 0 || result.duration > 1440 || result.elapsed < 0 ||
            result.elapsed >= result.duration)
            invalid("Invalid Atmosphere transition duration or elapsed");
    }
    return result;
}
DecodedState decode_state(const nlohmann::ordered_json &source, bool checkpoint) {
    object(source, {"time", "entrySeen", "currentPlaylistUid", "cheats", "currentSpace",
                    "previousSpace", "spaceUidByInstance", "items", "jobs", "atmosphereBySpace"});
    DecodedState result;
    const auto time = GameTime::from_minutes(number(required(source, "time")));
    if (!time)
        invalid("World time must be finite and in [0, 1440).");
    result.time = *time;
    if (const auto found = source.find("entrySeen"); found != source.end())
        result.entry_seen = boolean(*found);
    else if (checkpoint)
        invalid("Missing saved runtime field: entrySeen");
    if (const auto found = source.find("currentPlaylistUid"); found != source.end())
        result.current_playlist_uid = identity_string(*found);
    const auto &cheats = required(source, "cheats");
    object(cheats, {"everEnabled", "speedUpGameplay"});
    result.cheats_ever_enabled = boolean(required(cheats, "everEnabled"));
    result.speed_up_gameplay = boolean(required(cheats, "speedUpGameplay"));
    result.current_space = identity_string(required(source, "currentSpace"));
    if (const auto found = source.find("previousSpace"); found != source.end())
        result.previous_space = identity_string(*found);
    const auto &spaces = required(source, "spaceUidByInstance");
    record(spaces);
    for (const auto &[id, uid] : spaces.items()) {
        key_identity(id);
        result.spaces.push_back({id, identity_string(uid)});
    }
    const auto &items = required(source, "items");
    array(items);
    result.items.reserve(items.size());
    for (const auto &item : items)
        result.items.push_back(decode_item(item, checkpoint));
    const auto &jobs = required(source, "jobs");
    array(jobs);
    result.jobs.reserve(jobs.size());
    for (const auto &job : jobs) {
        object(job, {"id", "ownerItemId", "productionUid", "durationMs", "remainingMs"});
        result.jobs.push_back(
            {identity_string(required(job, "id")), identity_string(required(job, "ownerItemId")),
             identity_string(required(job, "productionUid")), integer(required(job, "durationMs")),
             integer(required(job, "remainingMs"))});
    }
    if (const auto found = source.find("atmosphereBySpace"); found != source.end()) {
        record(*found);
        result.atmospheres.emplace();
        for (const auto &[space, atmosphere] : found->items())
            result.atmospheres->push_back(decode_atmosphere(space, atmosphere));
    }
    return result;
}

Symbol admitted_symbol(const GameConfig &config, std::string_view value) {
    const auto found = config.symbols().find(value);
    if (!found)
        throw std::logic_error("Admitted definition name is absent from Config vocabulary");
    return *found;
}
StorageRange begin_range(std::size_t begin, std::size_t count) {
    if (begin > std::numeric_limits<std::uint32_t>::max() ||
        count > std::numeric_limits<std::uint32_t>::max() - begin)
        throw std::length_error("Runtime receipt capacity exhausted");
    return {static_cast<std::uint32_t>(begin), static_cast<std::uint32_t>(count)};
}
RuntimeState compact(const DecodedState &source, const GameConfig &config,
                     const std::shared_ptr<RuntimeMemory> &memory,
                     std::shared_ptr<SymbolTable> symbols) {
    checked_owners(config, memory, symbols);
    RuntimeState result(memory, std::move(symbols));
    // This load-local deduplication has no retained history. Canonical Space and
    // Job-owner fields share the same immutable text handles as their live owners.
    std::unordered_map<std::string_view, IdentityText> identities;
    auto text = [&](std::string_view raw) {
        const auto [found, fresh] = identities.try_emplace(raw);
        if (fresh)
            found->second = IdentityText(raw, memory);
        return found->second;
    };
    result.time = source.time;
    result.entry_seen = source.entry_seen;
    result.cheats_ever_enabled = source.cheats_ever_enabled;
    result.speed_up_gameplay = source.speed_up_gameplay;
    result.current_space = text(source.current_space);
    if (source.previous_space)
        result.previous_space = text(*source.previous_space);
    if (source.current_playlist_uid)
        result.current_playlist_uid = admitted_symbol(config, *source.current_playlist_uid);
    for (const auto &space : source.spaces)
        result.spaces.push_back({text(space.id), admitted_symbol(config, space.uid)});
    for (const auto &saved : source.items) {
        const auto *counters = saved.counters ? &*saved.counters : nullptr;
        const auto *inventories = saved.inventories ? &*saved.inventories : nullptr;
        const auto *schedule = saved.schedule ? &*saved.schedule : nullptr;
        const auto interaction_sequence = saved.interaction_sequence;
        // Full wide admission has already succeeded; the admitted Board contract
        // proves each coordinate is at most 63 before either uint8_t conversion.
        if (saved.position.x >= BoardGeometry::max_side ||
            saved.position.y >= BoardGeometry::max_side)
            throw std::logic_error("Admitted Item coordinates exceed compact Board storage");
        RuntimeItem item;
        item.id = text(saved.id);
        item.revision = saved.revision;
        item.item_uid = admitted_symbol(config, saved.item_uid);
        item.space = text(saved.space);
        item.x = static_cast<std::uint8_t>(saved.position.x);
        item.y = static_cast<std::uint8_t>(saved.position.y);
        if (saved.hold_id)
            item.hold_id = text(*saved.hold_id);
        if (counters) {
            item.flags |= RuntimeItem::counters_present;
            item.counters = begin_range(result.counters.size(), counters->size());
            for (const auto &receipt : *counters)
                result.counters.push_back({admitted_symbol(config, receipt.uid), receipt.state});
        }
        if (inventories) {
            item.flags |= RuntimeItem::inventories_present;
            item.inventories = begin_range(result.inventories.size(), inventories->size());
            for (const auto &binding : *inventories)
                result.inventories.push_back(
                    {admitted_symbol(config, binding.uid), text(binding.instance)});
        }
        if (schedule) {
            item.flags |= RuntimeItem::schedule_present;
            item.schedule = begin_range(result.schedules.size(), schedule->size());
            const auto reference = memory->issue_value_identity();
            for (const auto &receipt : *schedule)
                result.schedules.push_back({admitted_symbol(config, receipt.uid),
                                            receipt.remaining_ms, receipt.pulse_sequence,
                                            reference});
        }
        if (interaction_sequence) {
            item.flags |= RuntimeItem::interaction_sequence_present;
            item.interaction_sequence = *interaction_sequence;
        }
        if (result.item_slots.size() >= std::numeric_limits<std::uint32_t>::max())
            throw std::length_error("Runtime Item capacity exhausted");
        const auto slot = static_cast<std::uint32_t>(result.item_slots.size());
        result.item_slots.push_back(item);
        result.item_order.push_back({slot, item.generation});
    }
    for (const auto &job : source.jobs)
        result.jobs.push_back({text(job.id), text(job.owner_item_id),
                               admitted_symbol(config, job.production_uid), job.duration_ms,
                               job.remaining_ms});
    result.has_atmosphere_overrides = source.atmospheres.has_value();
    if (source.atmospheres)
        for (const auto &saved : *source.atmospheres) {
            RuntimeAtmosphere atmosphere{text(saved.space),
                                         admitted_symbol(config, saved.atmosphere_uid),
                                         {},
                                         saved.duration,
                                         saved.elapsed};
            if (saved.from_atmosphere_uid)
                atmosphere.from_atmosphere_uid =
                    admitted_symbol(config, *saved.from_atmosphere_uid);
            result.atmospheres.push_back(atmosphere);
        }
    return result;
}

} // namespace

Checkpoint read_checkpoint(const nlohmann::ordered_json &checkpoint,
                           const nlohmann::ordered_json &revisions, const GameConfig &config,
                           const std::shared_ptr<RuntimeMemory> &memory,
                           std::shared_ptr<SymbolTable> symbols) {
    checked_owners(config, memory, symbols);
    object(checkpoint, {"sequence", "state"});
    const auto sequence = integer(required(checkpoint, "sequence"));
    auto decoded = decode_state(required(checkpoint, "state"), true);
    record(revisions);
    std::unordered_map<std::string_view, const nlohmann::ordered_json *> remaining;
    for (const auto &[id, revision] : revisions.items()) {
        // Admit every revision field before applying Item-order lookup, as the
        // bootstrap's structural codec does before constructing the engine.
        static_cast<void>(identity_string(revision));
        remaining.emplace(id, &revision);
    }
    for (auto &item : decoded.items) {
        const auto found = remaining.find(item.id);
        if (found == remaining.end())
            invalid("Initial Item revision is missing.");
        item.revision = IdentityText(identity_string(*found->second), memory);
        remaining.erase(found);
    }
    if (!remaining.empty())
        invalid("Initial revisions name absent Items.");
    assert_valid(decoded, config);
    return {sequence, compact(decoded, config, memory, std::move(symbols))};
}

RuntimeState read_state(const nlohmann::ordered_json &saved, const GameConfig &config,
                        RuntimeIdentity &identity, const std::shared_ptr<RuntimeMemory> &memory,
                        std::shared_ptr<SymbolTable> symbols) {
    checked_owners(config, memory, symbols);
    auto decoded = decode_state(saved, false);
    for (auto &item : decoded.items) {
        const auto found = config.symbols().find(item.item_uid);
        if (!found || !config.item(*found))
            throw EngineError::domain(DomainTag::item_not_found, {{"itemUid", item.item_uid}},
                                      "Item " + item.item_uid + " is missing.");
        item.revision = IdentityText::prefixed("revision:", issue_identity(identity), memory);
    }
    assert_valid(decoded, config);
    const auto home = config.symbols().text(config.home_instance());
    if (std::ranges::none_of(decoded.spaces, [&](const auto &space) { return space.id == home; })) {
        RuntimeCheckResult result{
            {InventoryIssue{{},
                            std::string(home),
                            {std::string("spaceUidByInstance"), std::string(home)},
                            InventoryIssueReason::uninitialized_instance}}};
        throw EngineError::domain(DomainTag::runtime_invalid,
                                  {{"result", write_runtime_check_result(result)}},
                                  "The Game runtime is invalid.");
    }
    return compact(decoded, config, memory, std::move(symbols));
}

} // namespace serakki
