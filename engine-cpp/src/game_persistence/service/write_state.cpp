#include "game_persistence/service/write_state.hpp"
#include "counter/service/write_counter.hpp"
#include "game_json/service/json_output.hpp"
#include "item_location/service/write_location.hpp"
#include "runtime_memory/service/pooled_allocator.hpp"
#include <stdexcept>

namespace serakki {
namespace {
std::shared_ptr<RuntimeMemory> checked_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory)
        throw std::invalid_argument("Captured Item requires memory owner.");
    return memory;
}
void key(JsonOutput &output, std::uint64_t number) {
    output.character('"');
    output.unsigned_integer(number);
    output.raw("\":");
}
template <typename CounterAt, typename ScheduleAt>
void append_item_fields(JsonOutput &output, const RuntimeItem &item, CounterAt counter_at,
                        ScheduleAt schedule_at) {
    output.raw("{\"id\":");
    output.unsigned_integer(item.id);
    output.raw(",\"revision\":");
    output.unsigned_integer(item.revision);
    if (item.hold_id) {
        output.raw(",\"itemHoldId\":");
        output.unsigned_integer(item.hold_id);
    }
    output.raw(",\"itemUid\":");
    output.unsigned_integer(item.item_uid.value);
    output.raw(",\"location\":");
    append_location(output, item.location());
    if (item.has_counters()) {
        output.raw(",\"counters\":{");
        for (std::size_t offset = 0; offset < item.counters.count; ++offset) {
            if (offset)
                output.character(',');
            const auto &receipt = counter_at(offset);
            key(output, receipt.uid.value);
            append_counter(output, receipt.state);
        }
        output.character('}');
    }
    if (item.has_schedule()) {
        output.raw(",\"schedule\":{");
        for (std::size_t offset = 0; offset < item.schedule.count; ++offset) {
            if (offset)
                output.character(',');
            const auto &receipt = schedule_at(offset);
            key(output, receipt.uid.value);
            output.raw("{\"remainingMs\":");
            output.unsigned_integer(receipt.remaining_ms);
            output.character('}');
        }
        output.character('}');
    }
    output.character('}');
}
} // namespace
CapturedItem::CapturedItem(const RuntimeItem &value, const RuntimeState &state,
                           std::shared_ptr<RuntimeMemory> memory)
    : memory_(checked_memory(std::move(memory))), item(value), counters(memory_.get()),
      schedules(memory_.get()) {
    if (!item.has_counters())
        item.counters = {};
    if (!item.has_schedule())
        item.schedule = {};
    for (std::size_t offset = 0; offset < item.counters.count; ++offset)
        counters.push_back(state.counters.at(item.counters.begin + offset));
    for (std::size_t offset = 0; offset < item.schedule.count; ++offset)
        schedules.push_back(state.schedules.at(item.schedule.begin + offset));
    item.counters.begin = 0;
    item.schedule.begin = 0;
}
std::shared_ptr<const CapturedItem> capture_item(const RuntimeItem &item, const RuntimeState &state,
                                                 std::shared_ptr<RuntimeMemory> memory) {
    auto owner = checked_memory(std::move(memory));
    return std::allocate_shared<CapturedItem>(PooledAllocator<CapturedItem>{owner}, item, state,
                                              owner);
}
void append_terminal_item(JsonOutput &output, const CapturedItem &item, const GameConfig &) {
    append_item_fields(
        output, item.item, [&](std::size_t i) -> const auto & { return item.counters.at(i); },
        [&](std::size_t i) -> const auto & { return item.schedules.at(i); });
}
void append_runtime_item(JsonOutput &output, const RuntimeItem &item, const RuntimeState &state,
                         const GameConfig &) {
    append_item_fields(
        output, item,
        [&](std::size_t i) -> const auto & { return state.counters.at(item.counters.begin + i); },
        [&](std::size_t i) -> const auto & { return state.schedules.at(item.schedule.begin + i); });
}
void append_cheats_state(JsonOutput &output, const RuntimeState &state) {
    output.raw("{\"everEnabled\":");
    output.boolean(state.cheats_ever_enabled);
    output.raw(",\"speedUpGameplay\":");
    output.boolean(state.speed_up_gameplay);
    output.character('}');
}
void append_runtime_job(JsonOutput &output, const RuntimeJob &job, const GameConfig &) {
    output.raw("{\"id\":");
    output.unsigned_integer(job.id);
    output.raw(",\"ownerItemId\":");
    output.unsigned_integer(job.owner_item_id);
    output.raw(",\"productionUid\":");
    output.unsigned_integer(job.production_uid.value);
    output.raw(",\"durationMs\":");
    output.unsigned_integer(job.duration_ms);
    output.raw(",\"remainingMs\":");
    output.unsigned_integer(job.remaining_ms);
    output.character('}');
}
void append_state(JsonOutput &output, const RuntimeState &state, const GameConfig &config) {
    output.raw("{\"time\":");
    output.number(state.time.minutes());
    output.raw(",\"entrySeen\":");
    output.boolean(state.entry_seen);
    output.raw(",\"cheats\":");
    append_cheats_state(output, state);
    output.raw(",\"currentSpace\":");
    output.unsigned_integer(state.current_space);
    if (state.previous_space) {
        output.raw(",\"previousSpace\":");
        output.unsigned_integer(state.previous_space);
    }
    if (state.current_playlist_uid.present()) {
        output.raw(",\"currentPlaylistUid\":");
        output.unsigned_integer(state.current_playlist_uid.value);
    }
    output.raw(",\"spaces\":[");
    for (std::size_t i = 0; i < state.spaces.size(); ++i) {
        if (i)
            output.character(',');
        const auto &row = state.spaces.at(i);
        output.raw("{\"id\":");
        output.unsigned_integer(row.id);
        output.raw(",\"ownerId\":");
        output.unsigned_integer(row.owner_id);
        output.raw(",\"creatingDef\":");
        output.unsigned_integer(row.creating_def.value);
        output.raw(",\"activeDef\":");
        output.unsigned_integer(row.active_def.value);
        output.character('}');
    }
    output.raw("],\"items\":[");
    for (std::size_t i = 0; i < state.item_count(); ++i) {
        if (i)
            output.character(',');
        append_runtime_item(output, state.item(i), state, config);
    }
    output.raw("],\"jobs\":[");
    for (std::size_t i = 0; i < state.jobs.size(); ++i) {
        if (i)
            output.character(',');
        append_runtime_job(output, state.jobs.at(i), config);
    }
    output.character(']');
    if (state.has_atmosphere_overrides) {
        output.raw(",\"atmosphereBySpace\":{");
        for (std::size_t i = 0; i < state.atmospheres.size(); ++i) {
            if (i)
                output.character(',');
            const auto &value = state.atmospheres.at(i);
            key(output, value.space);
            output.raw("{\"atmosphereUid\":");
            output.unsigned_integer(value.atmosphere_uid.value);
            if (value.from_atmosphere_uid.present()) {
                output.raw(",\"transition\":{\"fromAtmosphereUid\":");
                output.unsigned_integer(value.from_atmosphere_uid.value);
                output.raw(",\"duration\":");
                output.number(value.duration);
                output.raw(",\"elapsed\":");
                output.number(value.elapsed);
                output.character('}');
            }
            output.character('}');
        }
        output.character('}');
    }
    output.character('}');
}
void append_checkpoint(JsonOutput &output, const Checkpoint &checkpoint, const GameConfig &config) {
    output.raw("{\"sequence\":");
    output.unsigned_integer(checkpoint.sequence);
    output.raw(",\"identityCursor\":");
    output.unsigned_integer(checkpoint.identity_cursor);
    output.raw(",\"random\":[");
    for (std::size_t i = 0; i < checkpoint.random.size(); ++i) {
        if (i)
            output.character(',');
        output.unsigned_integer(checkpoint.random[i]);
    }
    output.raw("],\"state\":");
    append_state(output, checkpoint.state, config);
    output.character('}');
}
nlohmann::ordered_json write_terminal_item(const CapturedItem &value, const GameConfig &config) {
    JsonOutput o;
    append_terminal_item(o, value, config);
    return o.captured_dom_from_wire();
}
nlohmann::ordered_json write_runtime_item(const RuntimeItem &value, const RuntimeState &state,
                                          const GameConfig &config) {
    JsonOutput o;
    append_runtime_item(o, value, state, config);
    return o.captured_dom_from_wire();
}
nlohmann::ordered_json write_runtime_job(const RuntimeJob &value, const GameConfig &config) {
    JsonOutput o;
    append_runtime_job(o, value, config);
    return o.captured_dom_from_wire();
}
nlohmann::ordered_json write_cheats_state(const RuntimeState &state) {
    JsonOutput o;
    append_cheats_state(o, state);
    return o.captured_dom_from_wire();
}
nlohmann::ordered_json write_state(const RuntimeState &state, const GameConfig &config) {
    JsonOutput o;
    append_state(o, state, config);
    return o.captured_dom_from_wire();
}
nlohmann::ordered_json write_checkpoint(const Checkpoint &checkpoint, const GameConfig &config) {
    JsonOutput o;
    append_checkpoint(o, checkpoint, config);
    return o.captured_dom_from_wire();
}
} // namespace serakki
