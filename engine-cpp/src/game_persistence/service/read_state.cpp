#include "game_persistence/service/read_state.hpp"
#include "engine_symbol/service/read_symbol.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_persistence/schema/decoded_state.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/assert_valid.hpp"
#include "runtime_id/service/read_runtime_id.hpp"
#include <algorithm>
#include <cmath>
#include <unordered_set>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
[[noreturn]] void invalid() {
    throw EngineError(ErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
}
void object(const Json &source, std::initializer_list<std::string_view> fields) {
    if (!source.is_object())
        invalid();
    for (const auto &[key, value] : source.items()) {
        static_cast<void>(value);
        if (std::ranges::find(fields, key) == fields.end())
            invalid();
    }
}
std::uint64_t integer(const Json &value) { return read_runtime_id(value, true); }
double number(const Json &value) {
    if (!value.is_number())
        invalid();
    const auto result = value.get<double>();
    if (!std::isfinite(result))
        invalid();
    return result;
}
CounterNumber counter_number(const Json &value) {
    const auto result = CounterNumber::from_number(number(value));
    if (!result)
        invalid();
    return *result;
}
CounterState counter(const Json &source) {
    object(source, {"value", "min", "max"});
    CounterState result{counter_number(source.at("value")), {}, {}};
    if (source.contains("min"))
        result.min = counter_number(source.at("min"));
    if (source.contains("max"))
        result.max = counter_number(source.at("max"));
    if (!result.is_valid())
        invalid();
    return result;
}
DecodedState decode(const Json &source) {
    object(source, {"time", "entrySeen", "cheats", "currentSpace", "previousSpace",
                    "currentPlaylistUid", "spaces", "items", "jobs", "atmosphereBySpace"});
    DecodedState result;
    const auto time = GameTime::from_minutes(number(source.at("time")));
    if (!time)
        invalid();
    result.time = *time;
    result.entry_seen = source.at("entrySeen").get<bool>();
    const auto &cheats = source.at("cheats");
    object(cheats, {"everEnabled", "speedUpGameplay"});
    result.cheats_ever_enabled = cheats.at("everEnabled").get<bool>();
    result.speed_up_gameplay = cheats.at("speedUpGameplay").get<bool>();
    result.current_space = read_runtime_id(source.at("currentSpace"), true);
    if (source.contains("previousSpace"))
        result.previous_space = read_runtime_id(source.at("previousSpace"));
    if (source.contains("currentPlaylistUid"))
        result.current_playlist_uid = read_author_uid(source.at("currentPlaylistUid"));
    const auto &spaces = source.at("spaces");
    if (!spaces.is_array())
        invalid();
    for (const auto &row : spaces) {
        object(row, {"id", "ownerId", "creatingDef", "activeDef"});
        result.spaces.push_back(
            {read_runtime_id(row.at("id")), read_runtime_id(row.at("ownerId"), true),
             read_author_uid(row.at("creatingDef")), read_author_uid(row.at("activeDef"))});
    }
    const auto &items = source.at("items");
    if (!items.is_array())
        invalid();
    for (const auto &row : items) {
        object(row,
               {"id", "revision", "itemHoldId", "itemUid", "location", "counters", "schedule"});
        DecodedItem item;
        item.value.id = read_runtime_id(row.at("id"));
        item.value.revision = read_runtime_id(row.at("revision"));
        if (row.contains("itemHoldId"))
            item.value.hold_id = read_runtime_id(row.at("itemHoldId"));
        item.value.item_uid = read_author_uid(row.at("itemUid"));
        const auto &location = row.at("location");
        object(location, {"space", "position"});
        item.value.space = read_runtime_id(location.at("space"));
        const auto &position = location.at("position");
        object(position, {"x", "y"});
        item.position = {integer(position.at("x")), integer(position.at("y"))};
        if (const auto values = row.find("counters"); values != row.end()) {
            if (!values->is_object())
                invalid();
            item.counters.emplace();
            for (const auto &[key, value] : values->items())
                item.counters->push_back({read_author_key(key), counter(value)});
            std::ranges::sort(*item.counters, {}, &CounterReceipt::uid);
        }
        if (const auto values = row.find("schedule"); values != row.end()) {
            if (!values->is_object())
                invalid();
            item.schedule.emplace();
            for (const auto &[key, value] : values->items()) {
                object(value, {"remainingMs"});
                item.schedule->push_back(
                    {read_author_key(key), integer(value.at("remainingMs")), 0});
            }
            std::ranges::sort(*item.schedule, {}, &ScheduleReceipt::uid);
        }
        result.items.push_back(std::move(item));
    }
    const auto &jobs = source.at("jobs");
    if (!jobs.is_array())
        invalid();
    for (const auto &row : jobs) {
        object(row, {"id", "ownerItemId", "productionUid", "durationMs", "remainingMs"});
        result.jobs.push_back({read_runtime_id(row.at("id")),
                               read_runtime_id(row.at("ownerItemId")),
                               read_author_uid(row.at("productionUid")),
                               integer(row.at("durationMs")), integer(row.at("remainingMs"))});
    }
    if (const auto rows = source.find("atmosphereBySpace"); rows != source.end()) {
        if (!rows->is_object())
            invalid();
        result.atmospheres.emplace();
        for (const auto &[key, row] : rows->items()) {
            object(row, {"atmosphereUid", "transition"});
            RuntimeAtmosphere value;
            value.space = read_runtime_key(key);
            value.atmosphere_uid = read_author_uid(row.at("atmosphereUid"));
            if (const auto transition = row.find("transition"); transition != row.end()) {
                object(*transition, {"fromAtmosphereUid", "duration", "elapsed"});
                value.from_atmosphere_uid = read_author_uid(transition->at("fromAtmosphereUid"));
                value.duration = number(transition->at("duration"));
                value.elapsed = number(transition->at("elapsed"));
            }
            result.atmospheres->push_back(value);
        }
        std::stable_sort(result.atmospheres->begin(), result.atmospheres->end(),
                         [](const auto &a, const auto &b) {
                             constexpr RuntimeId limit = UINT32_MAX;
                             const bool ai = a.space < limit, bi = b.space < limit;
                             return ai != bi ? ai : (ai && a.space < b.space);
                         });
    }
    return result;
}
RuntimeState compact(const DecodedState &source, std::shared_ptr<const GameConfig> config,
                     const std::shared_ptr<RuntimeMemory> &memory) {
    assert_valid(source, *config);
    RuntimeState state(memory, std::move(config));
    state.time = source.time;
    state.entry_seen = source.entry_seen;
    state.cheats_ever_enabled = source.cheats_ever_enabled;
    state.speed_up_gameplay = source.speed_up_gameplay;
    state.current_space = source.current_space;
    state.previous_space = source.previous_space;
    state.current_playlist_uid = source.current_playlist_uid;
    for (const auto &row : source.spaces)
        state.spaces.push_back(row);
    for (const auto &row : source.items) {
        auto item = row.value;
        item.x = static_cast<std::uint8_t>(row.position.x);
        item.y = static_cast<std::uint8_t>(row.position.y);
        if (row.counters) {
            item.flags |= RuntimeItem::counters_present;
            item.counters = state.counters.allocate(*row.counters);
        }
        if (row.schedule) {
            auto schedules = *row.schedule;
            const auto reference = memory->issue_value_identity();
            for (auto &entry : schedules)
                entry.reference = reference;
            item.flags |= RuntimeItem::schedule_present;
            item.schedule = state.schedules.allocate(schedules);
        }
        static_cast<void>(state.append_item(item));
    }
    for (const auto &row : source.jobs)
        state.jobs.push_back(row);
    if (source.atmospheres) {
        state.has_atmosphere_overrides = true;
        for (const auto &row : *source.atmospheres)
            state.atmospheres.push_back(row);
    }
    return state;
}
} // namespace
RuntimeState read_state(const Json &source, std::shared_ptr<const GameConfig> config,
                        const std::shared_ptr<RuntimeMemory> &memory) try {
    if (!config || !memory)
        throw std::invalid_argument("Restore requires Config and memory.");
    return compact(decode(source), std::move(config), memory);
} catch (const Json::exception &) {
    invalid();
} catch (const std::invalid_argument &) {
    invalid();
}
Checkpoint read_checkpoint(const Json &source, std::shared_ptr<const GameConfig> config,
                           const std::shared_ptr<RuntimeMemory> &memory) try {
    object(source, {"sequence", "identityCursor", "random", "state"});
    const auto sequence = integer(source.at("sequence"));
    const auto cursor = integer(source.at("identityCursor"));
    SeededRandom::Words words{};
    const auto &random = source.at("random");
    if (!random.is_array() || random.size() != 4)
        invalid();
    for (std::size_t i = 0; i < 4; ++i) {
        const auto word = integer(random.at(i));
        if (word > UINT32_MAX)
            invalid();
        words[i] = static_cast<std::uint32_t>(word);
    }
    static_cast<void>(SeededRandom(words));
    auto state = read_state(source.at("state"), std::move(config), memory);
    const auto issued = [&](RuntimeId id) {
        if (!id || id > cursor)
            invalid();
    };
    std::unordered_set<RuntimeId> seen;
    const auto unique = [&](RuntimeId id) {
        issued(id);
        if (!seen.insert(id).second)
            invalid();
    };
    for (std::size_t i = 0; i < state.spaces.size(); ++i)
        unique(state.spaces.at(i).id);
    for (std::size_t i = 0; i < state.item_count(); ++i) {
        const auto &item = state.item(i);
        unique(item.id);
        unique(item.revision);
        if (item.hold_id)
            unique(item.hold_id);
    }
    for (std::size_t i = 0; i < state.jobs.size(); ++i)
        unique(state.jobs.at(i).id);
    return {sequence, std::move(state), cursor, words};
} catch (const Json::exception &) {
    invalid();
} catch (const std::invalid_argument &) {
    invalid();
}
} // namespace serakki
