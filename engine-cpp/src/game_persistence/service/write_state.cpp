#include "game_persistence/service/write_state.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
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

nlohmann::ordered_json write_counter(const CounterState &state) {
    nlohmann::ordered_json result{{"value", state.value.number()}};
    if (state.min)
        result["min"] = state.min->number();
    if (state.max)
        result["max"] = state.max->number();
    return result;
}

template <typename CounterAt, typename InventoryAt, typename ScheduleAt>
nlohmann::ordered_json write_item_fields(const RuntimeItem &item, const SymbolTable &symbols,
                                         CounterAt counter_at, InventoryAt inventory_at,
                                         ScheduleAt schedule_at, bool terminal) {
    nlohmann::ordered_json result{
        {"id", item.id.text()},
        {"itemUid", symbols.text(item.item_uid)},
        {"location", {{"space", item.space.text()}, {"position", {{"x", item.x}, {"y", item.y}}}}}};
    if (item.has_counters()) {
        auto states = nlohmann::ordered_json::object();
        for (std::size_t offset = 0; offset < item.counters.count; ++offset) {
            const auto &receipt = counter_at(offset);
            states[std::string(symbols.text(receipt.uid))] = write_counter(receipt.state);
        }
        result["counters"] = std::move(states);
    }
    if (item.has_inventories()) {
        auto states = nlohmann::ordered_json::object();
        for (std::size_t offset = 0; offset < item.inventories.count; ++offset) {
            const auto &receipt = inventory_at(offset);
            states[std::string(symbols.text(receipt.creating_space_uid))] = receipt.instance.text();
        }
        result["inventories"] = std::move(states);
    }
    if (item.has_schedule()) {
        auto states = nlohmann::ordered_json::object();
        for (std::size_t offset = 0; offset < item.schedule.count; ++offset) {
            const auto &receipt = schedule_at(offset);
            states[std::string(symbols.text(receipt.uid))] = {
                {"remainingMs", receipt.remaining_ms}, {"pulseSequence", receipt.pulse_sequence}};
        }
        result["schedule"] = std::move(states);
    }
    if (item.has_interaction_sequence())
        result["interactionSequence"] = item.interaction_sequence;
    if (terminal && item.hold_id.present())
        result["itemHoldId"] = item.hold_id.text();
    return result;
}

void hydrate_terminal(nlohmann::ordered_json &result, const RuntimeItem &item,
                      const GameConfig &config) {
    const auto *definition = config.item(item.item_uid);
    if (!definition)
        throw EngineError(ErrorCode::invalid_runtime, "Removed Item definition is missing.");
    result.erase("itemUid");
    result["item"] = *definition->source;
    result["revision"] = item.revision.text();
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

nlohmann::ordered_json write_terminal_item(const CapturedItem &captured, const GameConfig &config) {
    auto result = write_item_fields(
        captured.item, config.symbols(),
        [&](std::size_t offset) -> const auto & { return captured.counters.at(offset); },
        [&](std::size_t offset) -> const auto & { return captured.inventories.at(offset); },
        [&](std::size_t offset) -> const auto & { return captured.schedules.at(offset); }, true);
    hydrate_terminal(result, captured.item, config);
    return result;
}

nlohmann::ordered_json write_runtime_item(const RuntimeItem &item, const RuntimeState &state,
                                          const GameConfig &config) {
    auto result = write_item_fields(
        item, state.symbols(),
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
    hydrate_terminal(result, item, config);
    return result;
}

nlohmann::ordered_json write_state(const RuntimeState &state, const GameConfig &config) {
    nlohmann::ordered_json result{{"time", state.time.minutes()},
                                  {"entrySeen", state.entry_seen},
                                  {"cheats",
                                   {{"everEnabled", state.cheats_ever_enabled},
                                    {"speedUpGameplay", state.speed_up_gameplay}}},
                                  {"currentSpace", state.current_space.text()},
                                  {"spaceUidByInstance", nlohmann::ordered_json::object()},
                                  {"items", nlohmann::ordered_json::array()},
                                  {"jobs", nlohmann::ordered_json::array()}};
    if (state.current_playlist_uid.present())
        result["currentPlaylistUid"] = state.symbols().text(state.current_playlist_uid);
    if (state.previous_space.present())
        result["previousSpace"] = state.previous_space.text();
    for (std::size_t index = 0; index < state.spaces.size(); ++index) {
        const auto &space = state.spaces.at(index);
        result["spaceUidByInstance"][std::string(space.id.text())] =
            state.symbols().text(space.space_uid);
    }
    for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
        const auto &item = state.item(ordinal);
        result["items"].push_back(write_item_fields(
            item, state.symbols(),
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
            false));
    }
    for (std::size_t index = 0; index < state.jobs.size(); ++index) {
        const auto &job = state.jobs.at(index);
        result["jobs"].push_back({{"id", job.id.text()},
                                  {"ownerItemId", job.owner_item_id.text()},
                                  {"productionUid", state.symbols().text(job.production_uid)},
                                  {"durationMs", job.duration_ms},
                                  {"remainingMs", job.remaining_ms}});
    }
    if (state.has_atmosphere_overrides) {
        auto states = nlohmann::ordered_json::object();
        for (std::size_t index = 0; index < state.atmospheres.size(); ++index) {
            const auto &atmosphere = state.atmospheres.at(index);
            nlohmann::ordered_json value{
                {"atmosphereUid", state.symbols().text(atmosphere.atmosphere_uid)}};
            if (atmosphere.from_atmosphere_uid.present())
                value["transition"] = {
                    {"fromAtmosphereUid", state.symbols().text(atmosphere.from_atmosphere_uid)},
                    {"duration", atmosphere.duration},
                    {"elapsed", atmosphere.elapsed}};
            states[std::string(atmosphere.space.text())] = std::move(value);
        }
        result["atmosphereBySpace"] = std::move(states);
    }
    // Definition source belongs only to hydrated terminal Item projection.
    static_cast<void>(config);
    return result;
}

nlohmann::ordered_json write_checkpoint(const Checkpoint &checkpoint, const GameConfig &config) {
    return {{"sequence", checkpoint.sequence}, {"state", write_state(checkpoint.state, config)}};
}

} // namespace serakki
