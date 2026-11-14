#include "game_persistence/service/write_state.hpp"

#include "counter/service/write_counter.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_json/service/json_output.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "item_location/service/write_location.hpp"
#include "runtime_memory/service/pooled_allocator.hpp"

#include <nlohmann/json.hpp>
#include <stdexcept>
#include <utility>

namespace serakki {
namespace {

std::shared_ptr<RuntimeMemory> checked_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory)
        throw std::invalid_argument("Captured Item receipts require their memory owner");
    return memory;
}

template <typename KeyAt, typename ValueAt>
void append_record(JsonOutput &output, std::size_t count, KeyAt key_at, ValueAt value_at) {
    output.begin_record();
    struct RecordScope {
        JsonOutput &output;
        ~RecordScope() noexcept { output.finish_record(); }
    } scope{output};
    for (std::size_t offset = 0; offset < count; ++offset)
        output.record_key(key_at(offset));
    output.character('{');
    bool comma = false;
    for (const auto &row : output.record_rows()) {
        if (comma)
            output.character(',');
        comma = true;
        output.string(row.key);
        output.character(':');
        value_at(row.index);
    }
    output.character('}');
}

template <typename CounterAt, typename InventoryAt, typename ScheduleAt>
void append_item_fields(JsonOutput &output, const RuntimeItem &item, const SymbolTable &symbols,
                        const GameConfig &config, CounterAt counter_at, InventoryAt inventory_at,
                        ScheduleAt schedule_at, bool terminal) {
    output.raw("{\"id\":");
    output.string(item.id.text());
    if (!terminal) {
        output.raw(",\"itemUid\":");
        output.string(symbols.text(item.item_uid));
    }
    output.raw(",\"location\":");
    append_location(output, item.space, {item.x, item.y});
    if (item.has_counters()) {
        output.raw(",\"counters\":");
        append_record(
            output, item.counters.count,
            [&](std::size_t offset) { return symbols.text(counter_at(offset).uid); },
            [&](std::size_t offset) { append_counter(output, counter_at(offset).state); });
    }
    if (item.has_inventories()) {
        output.raw(",\"inventories\":");
        append_record(
            output, item.inventories.count,
            [&](std::size_t offset) {
                return symbols.text(inventory_at(offset).creating_space_uid);
            },
            [&](std::size_t offset) { output.string(inventory_at(offset).instance.text()); });
    }
    if (item.has_schedule()) {
        output.raw(",\"schedule\":");
        append_record(
            output, item.schedule.count,
            [&](std::size_t offset) { return symbols.text(schedule_at(offset).uid); },
            [&](std::size_t offset) {
                const auto &receipt = schedule_at(offset);
                output.raw("{\"remainingMs\":");
                output.unsigned_integer(receipt.remaining_ms);
                output.raw(",\"pulseSequence\":");
                output.unsigned_integer(receipt.pulse_sequence);
                output.character('}');
            });
    }
    if (item.has_interaction_sequence()) {
        output.raw(",\"interactionSequence\":");
        output.unsigned_integer(item.interaction_sequence);
    }
    if (terminal) {
        if (item.hold_id.present()) {
            output.raw(",\"itemHoldId\":");
            output.string(item.hold_id.text());
        }
        const auto *definition = config.item(item.item_uid);
        if (!definition)
            throw EngineError(ErrorCode::invalid_runtime, "Removed Item definition is missing.");
        output.raw(",\"item\":");
        output.value(*definition->source);
        output.raw(",\"revision\":");
        output.string(item.revision.text());
    }
    output.character('}');
}

} // namespace

CapturedItem::CapturedItem(const RuntimeItem &value, const RuntimeState &state,
                           std::shared_ptr<RuntimeMemory> memory)
    : memory_(checked_memory(std::move(memory))), item(value), counters(memory_.get()),
      inventories(memory_.get()), schedules(memory_.get()) {
    if (!item.has_counters())
        item.counters = {};
    if (!item.has_inventories())
        item.inventories = {};
    if (!item.has_schedule())
        item.schedule = {};
    counters.reserve(item.counters.count);
    inventories.reserve(item.inventories.count);
    schedules.reserve(item.schedule.count);
    for (std::size_t offset = 0; offset < item.counters.count; ++offset)
        counters.push_back(
            state.counters.at(static_cast<std::size_t>(item.counters.begin) + offset));
    for (std::size_t offset = 0; offset < item.inventories.count; ++offset)
        inventories.push_back(
            state.inventories.at(static_cast<std::size_t>(item.inventories.begin) + offset));
    for (std::size_t offset = 0; offset < item.schedule.count; ++offset)
        schedules.push_back(
            state.schedules.at(static_cast<std::size_t>(item.schedule.begin) + offset));
    item.counters.begin = 0;
    item.inventories.begin = 0;
    item.schedule.begin = 0;
}

std::shared_ptr<const CapturedItem> capture_item(const RuntimeItem &item, const RuntimeState &state,
                                                 std::shared_ptr<RuntimeMemory> memory) {
    auto owner = checked_memory(std::move(memory));
    return std::allocate_shared<CapturedItem>(PooledAllocator<CapturedItem>{owner}, item, state,
                                              owner);
}

void append_terminal_item(JsonOutput &output, const CapturedItem &captured,
                          const GameConfig &config) {
    append_item_fields(
        output, captured.item, config.symbols(), config,
        [&](std::size_t offset) -> const auto & { return captured.counters.at(offset); },
        [&](std::size_t offset) -> const auto & { return captured.inventories.at(offset); },
        [&](std::size_t offset) -> const auto & { return captured.schedules.at(offset); }, true);
}
void append_runtime_item(JsonOutput &output, const RuntimeItem &item, const RuntimeState &state,
                         const GameConfig &config) {
    append_item_fields(
        output, item, state.symbols(), config,
        [&](std::size_t offset) -> const auto & {
            return state.counters.at(static_cast<std::size_t>(item.counters.begin) + offset);
        },
        [&](std::size_t offset) -> const auto & {
            return state.inventories.at(static_cast<std::size_t>(item.inventories.begin) + offset);
        },
        [&](std::size_t offset) -> const auto & {
            return state.schedules.at(static_cast<std::size_t>(item.schedule.begin) + offset);
        },
        true);
}
void append_cheats_state(JsonOutput &output, const RuntimeState &state) {
    output.raw("{\"everEnabled\":");
    output.boolean(state.cheats_ever_enabled);
    output.raw(",\"speedUpGameplay\":");
    output.boolean(state.speed_up_gameplay);
    output.character('}');
}
void append_runtime_job(JsonOutput &output, const RuntimeJob &job, const GameConfig &config) {
    output.raw("{\"id\":");
    output.string(job.id.text());
    output.raw(",\"ownerItemId\":");
    output.string(job.owner_item_id.text());
    output.raw(",\"productionUid\":");
    output.string(config.symbols().text(job.production_uid));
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
    output.string(state.current_space.text());
    output.raw(",\"spaceUidByInstance\":");
    append_record(
        output, state.spaces.size(),
        [&](std::size_t offset) { return state.spaces.at(offset).id.text(); },
        [&](std::size_t offset) {
            output.string(state.symbols().text(state.spaces.at(offset).space_uid));
        });
    output.raw(",\"items\":[");
    for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
        if (ordinal != 0)
            output.character(',');
        const auto &item = state.item(ordinal);
        append_item_fields(
            output, item, state.symbols(), config,
            [&](std::size_t offset) -> const auto & {
                return state.counters.at(static_cast<std::size_t>(item.counters.begin) + offset);
            },
            [&](std::size_t offset) -> const auto & {
                return state.inventories.at(static_cast<std::size_t>(item.inventories.begin) +
                                            offset);
            },
            [&](std::size_t offset) -> const auto & {
                return state.schedules.at(static_cast<std::size_t>(item.schedule.begin) + offset);
            },
            false);
    }
    output.raw("],\"jobs\":[");
    for (std::size_t index = 0; index < state.jobs.size(); ++index) {
        if (index != 0)
            output.character(',');
        append_runtime_job(output, state.jobs.at(index), config);
    }
    output.character(']');
    if (state.current_playlist_uid.present()) {
        output.raw(",\"currentPlaylistUid\":");
        output.string(state.symbols().text(state.current_playlist_uid));
    }
    if (state.previous_space.present()) {
        output.raw(",\"previousSpace\":");
        output.string(state.previous_space.text());
    }
    if (state.has_atmosphere_overrides) {
        output.raw(",\"atmosphereBySpace\":");
        append_record(
            output, state.atmospheres.size(),
            [&](std::size_t offset) { return state.atmospheres.at(offset).space.text(); },
            [&](std::size_t offset) {
                const auto &atmosphere = state.atmospheres.at(offset);
                output.raw("{\"atmosphereUid\":");
                output.string(state.symbols().text(atmosphere.atmosphere_uid));
                if (atmosphere.from_atmosphere_uid.present()) {
                    output.raw(",\"transition\":{\"fromAtmosphereUid\":");
                    output.string(state.symbols().text(atmosphere.from_atmosphere_uid));
                    output.raw(",\"duration\":");
                    output.number(atmosphere.duration);
                    output.raw(",\"elapsed\":");
                    output.number(atmosphere.elapsed);
                    output.character('}');
                }
                output.character('}');
            });
    }
    output.character('}');
}
void append_checkpoint(JsonOutput &output, const Checkpoint &checkpoint, const GameConfig &config) {
    output.raw("{\"sequence\":");
    output.unsigned_integer(checkpoint.sequence);
    output.raw(",\"state\":");
    append_state(output, checkpoint.state, config);
    output.character('}');
}
nlohmann::ordered_json write_terminal_item(const CapturedItem &captured, const GameConfig &config) {
    JsonOutput output;
    append_terminal_item(output, captured, config);
    return output.captured_dom_from_wire();
}
nlohmann::ordered_json write_runtime_item(const RuntimeItem &item, const RuntimeState &state,
                                          const GameConfig &config) {
    JsonOutput output;
    append_runtime_item(output, item, state, config);
    return output.captured_dom_from_wire();
}
nlohmann::ordered_json write_state(const RuntimeState &state, const GameConfig &config) {
    JsonOutput output;
    append_state(output, state, config);
    return output.captured_dom_from_wire();
}
nlohmann::ordered_json write_checkpoint(const Checkpoint &checkpoint, const GameConfig &config) {
    JsonOutput output;
    append_checkpoint(output, checkpoint, config);
    return output.captured_dom_from_wire();
}
nlohmann::ordered_json write_runtime_job(const RuntimeJob &job, const GameConfig &config) {
    JsonOutput output;
    append_runtime_job(output, job, config);
    return output.captured_dom_from_wire();
}
nlohmann::ordered_json write_cheats_state(const RuntimeState &state) {
    JsonOutput output;
    append_cheats_state(output, state);
    return output.captured_dom_from_wire();
}
} // namespace serakki
