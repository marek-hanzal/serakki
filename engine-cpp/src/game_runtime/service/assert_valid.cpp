#include "game_runtime/service/assert_valid.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_persistence/schema/decoded_state.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/schema/runtime_check_result.hpp"
#include "game_runtime/service/runtime_state.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <map>
#include <nlohmann/json.hpp>
#include <stdexcept>
#include <string_view>
#include <type_traits>
#include <unordered_map>
#include <unordered_set>
#include <utility>

namespace serakki {
namespace {

constexpr std::uint64_t max_safe_integer = 9'007'199'254'740'991;

struct CounterRead {
    std::string_view uid;
    CounterState state;
};
struct InventoryRead {
    std::string_view uid, instance;
};
struct ScheduleRead {
    std::string_view uid;
    std::uint64_t remaining_ms, pulse_sequence;
};
struct SpaceRead {
    std::string_view id, uid;
};
struct JobRead {
    std::string_view id, owner_item_id, production_uid;
    std::uint64_t duration_ms, remaining_ms;
};
struct AtmosphereRead {
    std::string_view space, uid;
    std::optional<std::string_view> from;
    double duration, elapsed;
};

struct NativeItemRead {
    const RuntimeItem &value;
    const RuntimeState &state;
    [[nodiscard]] std::string_view id() const { return value.id.text(); }
    [[nodiscard]] std::string_view uid() const { return state.symbols().text(value.item_uid); }
    [[nodiscard]] std::string_view space() const { return value.space.text(); }
    [[nodiscard]] Position position() const { return value.position(); }
    [[nodiscard]] std::size_t counter_count() const {
        return value.has_counters() ? value.counters.count : 0;
    }
    [[nodiscard]] CounterRead counter(std::size_t offset) const {
        const auto &receipt =
            state.counters.at(static_cast<std::size_t>(value.counters.begin) + offset);
        return {state.symbols().text(receipt.uid), receipt.state};
    }
    [[nodiscard]] std::size_t inventory_count() const {
        return value.has_inventories() ? value.inventories.count : 0;
    }
    [[nodiscard]] InventoryRead inventory(std::size_t offset) const {
        const auto &receipt =
            state.inventories.at(static_cast<std::size_t>(value.inventories.begin) + offset);
        return {state.symbols().text(receipt.creating_space_uid), receipt.instance.text()};
    }
    [[nodiscard]] bool has_schedule() const { return value.has_schedule(); }
    [[nodiscard]] std::size_t schedule_count() const {
        return value.has_schedule() ? value.schedule.count : 0;
    }
    [[nodiscard]] ScheduleRead schedule(std::size_t offset) const {
        const auto &receipt =
            state.schedules.at(static_cast<std::size_t>(value.schedule.begin) + offset);
        return {state.symbols().text(receipt.uid), receipt.remaining_ms, receipt.pulse_sequence};
    }
};
struct DecodedItemRead {
    const DecodedItem &value;
    [[nodiscard]] std::string_view id() const { return value.id; }
    [[nodiscard]] std::string_view uid() const { return value.item_uid; }
    [[nodiscard]] std::string_view space() const { return value.space; }
    [[nodiscard]] Position position() const { return value.position; }
    [[nodiscard]] std::size_t counter_count() const {
        return value.counters ? value.counters->size() : 0;
    }
    [[nodiscard]] CounterRead counter(std::size_t offset) const {
        if (!value.counters)
            throw std::logic_error("Counter reader requires a present receipt");
        const auto &receipt = value.counters->at(offset);
        return {receipt.uid, receipt.state};
    }
    [[nodiscard]] std::size_t inventory_count() const {
        return value.inventories ? value.inventories->size() : 0;
    }
    [[nodiscard]] InventoryRead inventory(std::size_t offset) const {
        if (!value.inventories)
            throw std::logic_error("Inventory reader requires a present receipt");
        const auto &receipt = value.inventories->at(offset);
        return {receipt.uid, receipt.instance};
    }
    [[nodiscard]] bool has_schedule() const { return value.schedule.has_value(); }
    [[nodiscard]] std::size_t schedule_count() const {
        return value.schedule ? value.schedule->size() : 0;
    }
    [[nodiscard]] ScheduleRead schedule(std::size_t offset) const {
        if (!value.schedule)
            throw std::logic_error("Schedule reader requires a present receipt");
        const auto &receipt = value.schedule->at(offset);
        return {receipt.uid, receipt.remaining_ms, receipt.pulse_sequence};
    }
};
struct NativeRead {
    const RuntimeState &state;
    [[nodiscard]] std::size_t item_count() const { return state.item_count(); }
    [[nodiscard]] NativeItemRead item(std::size_t index) const {
        return {state.item(index), state};
    }
    [[nodiscard]] std::size_t space_count() const { return state.spaces.size(); }
    [[nodiscard]] SpaceRead space(std::size_t index) const {
        const auto &value = state.spaces.at(index);
        return {value.id.text(), state.symbols().text(value.space_uid)};
    }
    [[nodiscard]] std::string_view current_space() const { return state.current_space.text(); }
    [[nodiscard]] std::optional<std::string_view> previous_space() const {
        return state.previous_space.present() ? std::optional{state.previous_space.text()}
                                              : std::nullopt;
    }
    [[nodiscard]] std::optional<std::string_view> playlist() const {
        return state.current_playlist_uid.present()
                   ? std::optional{state.symbols().text(state.current_playlist_uid)}
                   : std::nullopt;
    }
    [[nodiscard]] std::size_t job_count() const { return state.jobs.size(); }
    [[nodiscard]] JobRead job(std::size_t index) const {
        const auto &value = state.jobs.at(index);
        return {value.id.text(), value.owner_item_id.text(),
                state.symbols().text(value.production_uid), value.duration_ms, value.remaining_ms};
    }
    [[nodiscard]] std::size_t atmosphere_count() const {
        return state.has_atmosphere_overrides ? state.atmospheres.size() : 0;
    }
    [[nodiscard]] AtmosphereRead atmosphere(std::size_t index) const {
        const auto &value = state.atmospheres.at(index);
        return {value.space.text(), state.symbols().text(value.atmosphere_uid),
                value.from_atmosphere_uid.present()
                    ? std::optional{state.symbols().text(value.from_atmosphere_uid)}
                    : std::nullopt,
                value.duration, value.elapsed};
    }
};
struct DecodedRead {
    const DecodedState &state;
    [[nodiscard]] std::size_t item_count() const { return state.items.size(); }
    [[nodiscard]] DecodedItemRead item(std::size_t index) const { return {state.items.at(index)}; }
    [[nodiscard]] std::size_t space_count() const { return state.spaces.size(); }
    [[nodiscard]] SpaceRead space(std::size_t index) const {
        const auto &value = state.spaces.at(index);
        return {value.id, value.uid};
    }
    [[nodiscard]] std::string_view current_space() const { return state.current_space; }
    [[nodiscard]] std::optional<std::string_view> previous_space() const {
        return state.previous_space ? std::optional<std::string_view>{*state.previous_space}
                                    : std::nullopt;
    }
    [[nodiscard]] std::optional<std::string_view> playlist() const {
        return state.current_playlist_uid
                   ? std::optional<std::string_view>{*state.current_playlist_uid}
                   : std::nullopt;
    }
    [[nodiscard]] std::size_t job_count() const { return state.jobs.size(); }
    [[nodiscard]] JobRead job(std::size_t index) const {
        const auto &value = state.jobs.at(index);
        return {value.id, value.owner_item_id, value.production_uid, value.duration_ms,
                value.remaining_ms};
    }
    [[nodiscard]] std::size_t atmosphere_count() const {
        return state.atmospheres ? state.atmospheres->size() : 0;
    }
    [[nodiscard]] AtmosphereRead atmosphere(std::size_t index) const {
        if (!state.atmospheres)
            throw std::logic_error("Atmosphere reader requires a present receipt");
        const auto &value = state.atmospheres->at(index);
        return {value.space, value.atmosphere_uid,
                value.from_atmosphere_uid
                    ? std::optional<std::string_view>{*value.from_atmosphere_uid}
                    : std::nullopt,
                value.duration, value.elapsed};
    }
};

Symbol find_symbol(const GameConfig &config, std::string_view text) {
    return config.symbols().find(text).value_or(Symbol{});
}
const ItemDefinition &definition(const GameConfig &config, std::string_view uid) {
    const auto *result = config.item(find_symbol(config, uid));
    if (!result)
        throw EngineError::domain(DomainTag::item_not_found, {{"itemUid", uid}},
                                  "Item " + std::string(uid) + " is missing.");
    return *result;
}

// Compare the exact JSON-array address without allocating its encoded spelling.
// These are the JSON.stringify string escapes used by the Space identity owner.
bool consume(std::string_view &encoded, std::string_view expected) {
    if (!encoded.starts_with(expected))
        return false;
    encoded.remove_prefix(expected.size());
    return true;
}
bool consume_json_string(std::string_view &encoded, std::string_view raw) {
    if (!consume(encoded, "\""))
        return false;
    constexpr std::string_view hex = "0123456789abcdef";
    for (char byte : raw) {
        switch (byte) {
        case '\"':
            if (!consume(encoded, "\\\""))
                return false;
            break;
        case '\\':
            if (!consume(encoded, "\\\\"))
                return false;
            break;
        case '\b':
            if (!consume(encoded, "\\b"))
                return false;
            break;
        case '\f':
            if (!consume(encoded, "\\f"))
                return false;
            break;
        case '\n':
            if (!consume(encoded, "\\n"))
                return false;
            break;
        case '\r':
            if (!consume(encoded, "\\r"))
                return false;
            break;
        case '\t':
            if (!consume(encoded, "\\t"))
                return false;
            break;
        default: {
            const auto code = static_cast<unsigned char>(byte);
            if (code < 0x20U) {
                const char escaped[]{'\\', 'u', '0', '0', hex[code >> 4U], hex[code & 15U]};
                if (!consume(encoded, std::string_view{escaped, sizeof(escaped)}))
                    return false;
            } else {
                if (encoded.empty() || encoded.front() != byte)
                    return false;
                encoded.remove_prefix(1);
            }
        }
        }
    }
    return consume(encoded, "\"");
}
bool matches_instance(std::string_view encoded, std::string_view uid,
                      std::optional<std::string_view> owner = std::nullopt) {
    if (!consume(encoded, owner ? "[\"inventory\"," : "[\"global\","))
        return false;
    if (owner && (!consume_json_string(encoded, *owner) || !consume(encoded, ",")))
        return false;
    return consume_json_string(encoded, uid) && consume(encoded, "]") && encoded.empty();
}

template <typename Read>
void check_inventories(const Read &read, const GameConfig &config, RuntimeCheckResult &result) {
    std::unordered_map<std::string_view, std::string_view> spaces;
    for (std::size_t index = 0; index < read.space_count(); ++index) {
        const auto value = read.space(index);
        spaces.emplace(value.id, value.uid);
    }
    std::unordered_map<std::string_view, std::size_t> owners;
    std::unordered_set<std::string_view> globals;
    for (const auto &source : config.spaces())
        globals.insert(config.symbols().text(source.global_instance));
    std::vector<std::size_t> roots;
    std::vector<bool> directly_contained(read.item_count());
    auto add = [&](std::string_view space, std::vector<RuntimeIssuePathPart> path,
                   InventoryIssueReason reason, std::optional<std::string_view> id = std::nullopt) {
        result.issues.emplace_back(
            InventoryIssue{id ? std::optional<std::string>{*id} : std::nullopt, std::string(space),
                           std::move(path), reason});
    };
    for (std::size_t index = 0; index < read.item_count(); ++index) {
        const auto item = read.item(index);
        for (std::size_t offset = 0; offset < item.inventory_count(); ++offset) {
            const auto binding = item.inventory(offset);
            auto path = [&] {
                return std::vector<RuntimeIssuePathPart>{std::string("items"), index,
                                                         std::string("inventories"),
                                                         std::string(binding.uid)};
            };
            if (owners.contains(binding.instance))
                add(binding.instance, path(), InventoryIssueReason::duplicate_owner, item.id());
            if (!matches_instance(binding.instance, binding.uid, item.id()))
                add(binding.instance, path(), InventoryIssueReason::invalid_instance, item.id());
            if (!config.space(find_symbol(config, binding.uid)))
                add(binding.instance, path(), InventoryIssueReason::missing_space, item.id());
            if (!spaces.contains(binding.instance))
                add(binding.instance, path(), InventoryIssueReason::uninitialized_instance,
                    item.id());
            if (item.space() == binding.instance) {
                add(binding.instance,
                    {std::string("items"), index, std::string("location"), std::string("space")},
                    InventoryIssueReason::self_contained, item.id());
                directly_contained[index] = true;
            }
            if (owners.emplace(binding.instance, index).second)
                roots.push_back(index);
        }
    }
    for (std::size_t index = 0; index < read.space_count(); ++index) {
        const auto space = read.space(index);
        auto path = [&] {
            return std::vector<RuntimeIssuePathPart>{std::string("spaceUidByInstance"),
                                                     std::string(space.id)};
        };
        if (!config.space(find_symbol(config, space.uid)))
            add(space.id, path(), InventoryIssueReason::missing_space);
        if (!globals.contains(space.id) && !owners.contains(space.id))
            add(space.id, path(), InventoryIssueReason::missing_owner);
    }
    if (!spaces.contains(read.current_space()))
        add(read.current_space(), {std::string("currentSpace")},
            InventoryIssueReason::uninitialized_instance);
    if (const auto previous = read.previous_space(); previous && !spaces.contains(*previous))
        add(*previous, {std::string("previousSpace")},
            InventoryIssueReason::uninitialized_instance);

    constexpr auto absent = std::numeric_limits<std::size_t>::max();
    std::vector<bool> settled(read.item_count()), cycle(read.item_count());
    std::vector<std::size_t> positions(read.item_count(), absent), path;
    for (const auto root : roots) {
        path.clear();
        auto owner = root;
        while (owner != absent && !settled[owner]) {
            if (positions[owner] != absent) {
                for (auto position = positions[owner]; position < path.size(); ++position)
                    cycle[path[position]] = true;
                break;
            }
            positions[owner] = path.size();
            path.push_back(owner);
            const auto next = owners.find(read.item(owner).space());
            owner = next == owners.end() ? absent : next->second;
        }
        for (const auto member : path) {
            settled[member] = true;
            positions[member] = absent;
        }
    }
    for (std::size_t index = 0; index < read.item_count(); ++index) {
        const auto item = read.item(index);
        auto location_path = [&] {
            return std::vector<RuntimeIssuePathPart>{std::string("items"), index,
                                                     std::string("location"), std::string("space")};
        };
        if (!spaces.contains(item.space()))
            add(item.space(), location_path(), InventoryIssueReason::uninitialized_instance,
                item.id());
        if (cycle[index] && !directly_contained[index])
            add(item.space(), location_path(), InventoryIssueReason::self_contained, item.id());
    }
}

template <typename ItemRead>
void check_schedule(const ItemRead &item, const ItemDefinition &source, const GameConfig &config,
                    RuntimeCheckResult &result) {
    if (!source.intervals)
        throw EngineError(ErrorCode::invalid_runtime,
                          "The Item's Interval definitions are invalid.");
    const auto &intervals = *source.intervals;
    bool invalid_phase = item.has_schedule() && item.schedule_count() != intervals.size();
    for (const auto &interval : intervals) {
        if (!interval.uid || !interval.interval_ms)
            throw EngineError(ErrorCode::invalid_runtime,
                              "The Item's Interval definitions are invalid.");
        // Every authored UID/period is admitted even after phase failure is known.
        if (!invalid_phase && item.has_schedule()) {
            bool found = false;
            for (std::size_t offset = 0; offset < item.schedule_count(); ++offset) {
                const auto receipt = item.schedule(offset);
                if (receipt.uid != config.symbols().text(*interval.uid))
                    continue;
                found = true;
                invalid_phase = receipt.remaining_ms == 0 ||
                                receipt.remaining_ms > max_safe_integer ||
                                receipt.remaining_ms > *interval.interval_ms ||
                                receipt.pulse_sequence > max_safe_integer;
                break;
            }
            if (!found)
                invalid_phase = true;
        }
    }
    std::optional<ScheduleIssueReason> reason;
    if (intervals.empty() && item.has_schedule())
        reason = ScheduleIssueReason::unexpected_state;
    else if (!intervals.empty() && !item.has_schedule())
        reason = ScheduleIssueReason::missing_state;
    else if (invalid_phase)
        reason = ScheduleIssueReason::invalid_phase;
    if (reason)
        result.issues.emplace_back(ItemScheduleIssue{std::string(item.id()), *reason});
}

template <typename Read>
void check_jobs(const Read &read, const GameConfig &config, RuntimeCheckResult &result) {
    if (read.job_count() == 0)
        return;
    std::unordered_map<std::string_view, std::size_t> owners, first_jobs, owner_groups;
    for (std::size_t index = 0; index < read.item_count(); ++index)
        owners.emplace(read.item(index).id(), index);
    std::vector<std::vector<std::size_t>> groups;
    for (std::size_t index = 0; index < read.job_count(); ++index) {
        const auto job = read.job(index);
        first_jobs.emplace(job.id, index);
        const auto [position, inserted] = owner_groups.emplace(job.owner_item_id, groups.size());
        if (inserted)
            groups.emplace_back();
        groups[position->second].push_back(index);
    }
    std::unordered_set<std::string_view> seen;
    std::vector<RuntimeCheckIssue> owner_issues, line_issues, time_issues;
    for (std::size_t index = 0; index < read.job_count(); ++index) {
        const auto entry = read.job(index);
        if (!seen.insert(entry.id).second)
            result.issues.emplace_back(DuplicateJobIdIssue{std::string(entry.id)});
        const auto job = read.job(first_jobs.at(entry.id));
        std::optional<JobTimeIssueReason> reason;
        if (job.duration_ms > max_safe_integer)
            reason = JobTimeIssueReason::invalid_duration;
        else if (job.remaining_ms > max_safe_integer)
            reason = JobTimeIssueReason::invalid_remaining;
        else if (job.remaining_ms > job.duration_ms)
            reason = JobTimeIssueReason::remaining_exceeds_duration;
        if (reason)
            time_issues.emplace_back(JobTimeInvalidIssue{std::string(job.id), job.duration_ms,
                                                         job.remaining_ms, *reason});
        const auto owner = owners.find(entry.owner_item_id);
        if (owner == owners.end()) {
            owner_issues.emplace_back(
                JobOwnerMissingIssue{std::string(entry.id), std::string(entry.owner_item_id)});
            continue;
        }
        const auto &source = definition(config, read.item(owner->second).uid());
        if (!source.production ||
            !source.production->line(find_symbol(config, entry.production_uid)))
            line_issues.emplace_back(JobLineMissingIssue{std::string(entry.id),
                                                         std::string(entry.owner_item_id),
                                                         std::string(entry.production_uid)});
    }
    for (auto &issue : owner_issues)
        result.issues.push_back(std::move(issue));
    for (const auto &group : groups) {
        if (group.size() < 2)
            continue;
        JobOwnerMultipleActiveIssue issue{std::string(read.job(group.front()).owner_item_id), {}};
        for (const auto index : group)
            issue.job_ids.emplace_back(read.job(index).id);
        result.issues.emplace_back(std::move(issue));
    }
    for (auto &issue : line_issues)
        result.issues.push_back(std::move(issue));
    for (auto &issue : time_issues)
        result.issues.push_back(std::move(issue));
}

struct LocationKey {
    std::string_view space;
    Position position;
    friend bool operator==(const LocationKey &, const LocationKey &) = default;
};
struct LocationHash {
    std::size_t operator()(const LocationKey &key) const noexcept {
        auto hash = std::hash<std::string_view>{}(key.space);
        hash ^=
            std::hash<std::uint64_t>{}(key.position.x) + 0x9e3779b9U + (hash << 6U) + (hash >> 2U);
        hash ^=
            std::hash<std::uint64_t>{}(key.position.y) + 0x9e3779b9U + (hash << 6U) + (hash >> 2U);
        return hash;
    }
};
template <typename Read>
void check_locations(const Read &read, const GameConfig &config, RuntimeCheckResult &result) {
    std::unordered_map<LocationKey, std::size_t, LocationHash> first;
    std::map<std::size_t, std::vector<std::string>> conflicts;
    for (std::size_t index = 0; index < read.item_count(); ++index) {
        const auto item = read.item(index);
        const auto [found, inserted] =
            first.emplace(LocationKey{item.space(), item.position()}, index);
        if (inserted)
            continue;
        const auto [group, fresh] = conflicts.try_emplace(found->second);
        if (fresh)
            group->second.emplace_back(read.item(found->second).id());
        group->second.emplace_back(item.id());
    }
    for (auto &[index, ids] : conflicts) {
        const auto item = read.item(index);
        result.issues.emplace_back(
            LocationOccupiedIssue{std::move(ids), {std::string(item.space()), item.position()}});
    }
    std::unordered_map<std::string_view, const SpaceDefinition *> geometry;
    for (std::size_t index = 0; index < read.space_count(); ++index) {
        const auto space = read.space(index);
        geometry.emplace(space.id, config.space(find_symbol(config, space.uid)));
    }
    for (std::size_t index = 0; index < read.item_count(); ++index) {
        const auto item = read.item(index);
        const auto found = geometry.find(item.space());
        if (found != geometry.end() && found->second &&
            !found->second->geometry().is_cell(item.position()))
            result.issues.emplace_back(LocationUnavailableIssue{
                std::string(item.id()), {std::string(item.space()), item.position()}});
    }
}

template <typename Read> void assert_model(const Read &read, const GameConfig &config) {
    // A missing definition precedes every diagnostic category, including earlier
    // Items' Counter receipts and the global Inventory relationships.
    for (std::size_t index = 0; index < read.item_count(); ++index)
        static_cast<void>(definition(config, read.item(index).uid()));
    RuntimeCheckResult result;
    for (std::size_t index = 0; index < read.item_count(); ++index) {
        const auto item = read.item(index);
        for (std::size_t offset = 0; offset < item.counter_count(); ++offset) {
            const auto receipt = item.counter(offset);
            std::optional<CounterStateIssueReason> reason;
            if (!config.has_counter(find_symbol(config, receipt.uid)))
                reason = CounterStateIssueReason::unexpected;
            else if (!receipt.state.is_valid())
                reason = CounterStateIssueReason::invalid;
            if (reason)
                result.issues.emplace_back(
                    CounterStateIssue{std::string(item.id()), std::string(receipt.uid), *reason});
        }
    }
    std::unordered_set<std::string_view> spaces;
    for (std::size_t index = 0; index < read.space_count(); ++index)
        spaces.insert(read.space(index).id);
    for (std::size_t index = 0; index < read.atmosphere_count(); ++index) {
        const auto value = read.atmosphere(index);
        const bool invalid_transition =
            value.from &&
            (!config.atmosphere(find_symbol(config, *value.from)) ||
             !std::isfinite(value.duration) || value.duration <= 0 || value.duration > 1440 ||
             !std::isfinite(value.elapsed) || value.elapsed < 0 || value.elapsed >= value.duration);
        if (!spaces.contains(value.space) || !config.atmosphere(find_symbol(config, value.uid)) ||
            invalid_transition)
            result.issues.emplace_back(AtmosphereStateIssue{std::string(value.space)});
    }
    if (const auto playlist = read.playlist();
        playlist && !config.has_playlist(find_symbol(config, *playlist)))
        result.issues.emplace_back(CurrentPlaylistMissingIssue{std::string(*playlist)});
    check_inventories(read, config, result);
    std::unordered_map<std::string_view, std::size_t> counts;
    for (std::size_t index = 0; index < read.item_count(); ++index)
        ++counts[read.item(index).id()];
    for (std::size_t index = 0; index < read.item_count(); ++index) {
        const auto id = read.item(index).id();
        if (auto &count = counts.at(id); count > 1) {
            result.issues.emplace_back(DuplicateItemIdIssue{std::string(id)});
            count = 0;
        }
    }
    for (std::size_t index = 0; index < read.item_count(); ++index) {
        const auto item = read.item(index);
        check_schedule(item, definition(config, item.uid()), config, result);
    }
    check_jobs(read, config, result);
    check_locations(read, config, result);
    if (!result.issues.empty())
        throw EngineError::domain(DomainTag::runtime_invalid,
                                  {{"result", write_runtime_check_result(result)}},
                                  "The Game runtime is invalid.");
}

std::string_view reason_name(CounterStateIssueReason reason) {
    switch (reason) {
    case CounterStateIssueReason::invalid:
        return "invalid";
    case CounterStateIssueReason::unexpected:
        return "unexpected";
    }
    std::unreachable();
}
std::string_view reason_name(InventoryIssueReason reason) {
    switch (reason) {
    case InventoryIssueReason::duplicate_owner:
        return "duplicate-owner";
    case InventoryIssueReason::invalid_instance:
        return "invalid-instance";
    case InventoryIssueReason::missing_space:
        return "missing-space";
    case InventoryIssueReason::missing_owner:
        return "missing-owner";
    case InventoryIssueReason::uninitialized_instance:
        return "uninitialized-instance";
    case InventoryIssueReason::self_contained:
        return "self-contained";
    }
    std::unreachable();
}
std::string_view reason_name(ScheduleIssueReason reason) {
    switch (reason) {
    case ScheduleIssueReason::unexpected_state:
        return "unexpected-state";
    case ScheduleIssueReason::missing_state:
        return "missing-state";
    case ScheduleIssueReason::invalid_phase:
        return "invalid-phase";
    }
    std::unreachable();
}
std::string_view reason_name(JobTimeIssueReason reason) {
    switch (reason) {
    case JobTimeIssueReason::invalid_duration:
        return "invalid-duration";
    case JobTimeIssueReason::invalid_remaining:
        return "invalid-remaining";
    case JobTimeIssueReason::remaining_exceeds_duration:
        return "remaining-exceeds-duration";
    }
    std::unreachable();
}
nlohmann::ordered_json write_location(const RuntimeIssueLocation &location) {
    return {{"space", location.space},
            {"position", {{"x", location.position.x}, {"y", location.position.y}}}};
}
template <typename Issue> nlohmann::ordered_json write_issue(const Issue &issue) {
    if constexpr (std::is_same_v<Issue, CounterStateIssue>)
        return {{"type", "item:counter"},
                {"itemId", issue.item_id},
                {"counterUid", issue.counter_uid},
                {"reason", reason_name(issue.reason)}};
    else if constexpr (std::is_same_v<Issue, AtmosphereStateIssue>)
        return {{"type", "atmosphere:state"}, {"space", issue.space}};
    else if constexpr (std::is_same_v<Issue, CurrentPlaylistMissingIssue>)
        return {{"type", "music:playlist-missing"}, {"playlistUid", issue.playlist_uid}};
    else if constexpr (std::is_same_v<Issue, InventoryIssue>) {
        auto path = nlohmann::ordered_json::array();
        for (const auto &part : issue.path)
            std::visit([&](const auto &value) { path.push_back(value); }, part);
        nlohmann::ordered_json result{{"type", "space:inventory"},
                                      {"space", issue.space},
                                      {"path", std::move(path)},
                                      {"reason", reason_name(issue.reason)}};
        if (issue.item_id)
            result["itemId"] = *issue.item_id;
        return result;
    } else if constexpr (std::is_same_v<Issue, DuplicateItemIdIssue>)
        return {{"type", "item:id:duplicate"}, {"itemId", issue.item_id}};
    else if constexpr (std::is_same_v<Issue, ItemScheduleIssue>)
        return {{"type", "item:schedule"},
                {"itemId", issue.item_id},
                {"reason", reason_name(issue.reason)}};
    else if constexpr (std::is_same_v<Issue, DuplicateJobIdIssue>)
        return {{"type", "job:id:duplicate"}, {"jobId", issue.job_id}};
    else if constexpr (std::is_same_v<Issue, JobOwnerMissingIssue>)
        return {{"type", "job:owner-missing"},
                {"jobId", issue.job_id},
                {"ownerItemId", issue.owner_item_id}};
    else if constexpr (std::is_same_v<Issue, JobOwnerMultipleActiveIssue>)
        return {{"type", "job:owner:multiple-active"},
                {"ownerItemId", issue.owner_item_id},
                {"jobIds", issue.job_ids}};
    else if constexpr (std::is_same_v<Issue, JobLineMissingIssue>)
        return {{"type", "job:line-missing"},
                {"jobId", issue.job_id},
                {"ownerItemId", issue.owner_item_id},
                {"productionUid", issue.production_uid}};
    else if constexpr (std::is_same_v<Issue, JobTimeInvalidIssue>)
        return {{"type", "job:time-invalid"},
                {"jobId", issue.job_id},
                {"durationMs", issue.duration_ms},
                {"remainingMs", issue.remaining_ms},
                {"reason", reason_name(issue.reason)}};
    else if constexpr (std::is_same_v<Issue, LocationOccupiedIssue>)
        return {{"type", "location:occupied"},
                {"itemIds", issue.item_ids},
                {"location", write_location(issue.location)}};
    else if constexpr (std::is_same_v<Issue, LocationUnavailableIssue>)
        return {{"type", "location:unavailable"},
                {"itemId", issue.item_id},
                {"location", write_location(issue.location)}};
    else
        static_assert(sizeof(Issue) == 0, "Every Runtime issue has an exact wire projection");
}

} // namespace

void assert_valid(const RuntimeState &state, const GameConfig &config) {
    if (&state.symbols() != &config.symbols())
        throw std::invalid_argument("Runtime validation requires its Config symbol owner");
    assert_model(NativeRead{state}, config);
}
void assert_valid(const DecodedState &state, const GameConfig &config) {
    assert_model(DecodedRead{state}, config);
}
nlohmann::ordered_json write_runtime_check_result(const RuntimeCheckResult &result) {
    auto issues = nlohmann::ordered_json::array();
    for (const auto &issue : result.issues)
        issues.push_back(std::visit([](const auto &value) { return write_issue(value); }, issue));
    return {{"issues", std::move(issues)}};
}

} // namespace serakki
