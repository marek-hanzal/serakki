#include "world_admission/service/world_admission.hpp"

#include "game_error/error/failure.hpp"

#include <algorithm>
#include <bit>
#include <charconv>
#include <cmath>
#include <functional>
#include <initializer_list>
#include <limits>
#include <stdexcept>
#include <string_view>
#include <unordered_map>
#include <unordered_set>

namespace serakki::next {
namespace {
using Json = nlohmann::ordered_json;

[[noreturn]] void malformed() {
    throw Failure(FailureCode::runtime, "Invalid numeric checkpoint.");
}
[[noreturn]] void invalid(const char *message) { throw Failure(FailureCode::runtime, message); }
void fields(const Json &value, std::initializer_list<std::string_view> allowed) {
    if (!value.is_object())
        malformed();
    for (const auto &[key, ignored] : value.items()) {
        static_cast<void>(ignored);
        if (std::ranges::find(allowed, key) == allowed.end())
            malformed();
    }
}
double number(const Json &value) {
    if (!value.is_number())
        malformed();
    const auto result = value.get<double>();
    if (!std::isfinite(result))
        malformed();
    return result;
}
std::uint64_t integer(const Json &value, bool zero = true) {
    const auto result = number(value);
    if (result < (zero ? 0 : 1) || result > static_cast<double>(last_identity) ||
        std::trunc(result) != result)
        malformed();
    return static_cast<std::uint64_t>(result);
}
DefinitionId definition(const Json &value) {
    const auto result = integer(value, false);
    if (result > std::numeric_limits<DefinitionId>::max())
        malformed();
    return static_cast<DefinitionId>(result);
}
std::uint64_t record_key(std::string_view text, std::uint64_t maximum) {
    std::uint64_t result = 0;
    const auto parsed = std::from_chars(text.data(), text.data() + text.size(), result);
    if (text.empty() || text.front() == '0' || parsed.ec != std::errc{} ||
        parsed.ptr != text.data() + text.size() || !result || result > maximum)
        malformed();
    return result;
}
CounterNumber counter_number(const Json &value) {
    const auto result = CounterNumber::admit(number(value));
    if (!result)
        malformed();
    return *result;
}
CounterReceipt counter(const Json &value) {
    fields(value, {"value", "min", "max"});
    CounterReceipt result{counter_number(value.at("value")), {}};
    if (const auto minimum = value.find("min"); minimum != value.end()) {
        result.bounds.minimum = counter_number(*minimum).units();
        result.bounds.present |= CounterBounds::has_minimum;
    }
    if (const auto maximum = value.find("max"); maximum != value.end()) {
        result.bounds.maximum = counter_number(*maximum).units();
        result.bounds.present |= CounterBounds::has_maximum;
    }
    if (!result.bounds.admits(result.value))
        malformed();
    return result;
}
const Json &array(const Json &source, const char *key) {
    const auto &value = source.at(key);
    if (!value.is_array())
        malformed();
    return value;
}

WorldImage decode_world(const Json &source) {
    fields(source, {"time", "entrySeen", "cheats", "currentSpace", "previousSpace",
                    "currentPlaylistUid", "spaces", "items", "jobs", "atmosphereBySpace"});
    WorldImage image;
    const auto time = Clock::admit(number(source.at("time")));
    if (!time)
        malformed();
    image.time = *time;
    image.entry_seen = source.at("entrySeen").get<bool>();
    const auto &cheats = source.at("cheats");
    fields(cheats, {"everEnabled", "speedUpGameplay"});
    image.cheats_ever_enabled = cheats.at("everEnabled").get<bool>();
    image.speed_up = cheats.at("speedUpGameplay").get<bool>();
    image.current = integer(source.at("currentSpace"));
    if (source.contains("previousSpace"))
        image.previous = integer(source.at("previousSpace"), false);
    if (source.contains("currentPlaylistUid"))
        image.playlist = definition(source.at("currentPlaylistUid"));

    for (const auto &value : array(source, "spaces")) {
        fields(value, {"id", "ownerId", "creatingDef", "activeDef"});
        image.spaces.push_back({integer(value.at("id"), false), integer(value.at("ownerId")),
                                definition(value.at("creatingDef")),
                                definition(value.at("activeDef"))});
    }
    for (const auto &value : array(source, "items")) {
        fields(value,
               {"id", "revision", "itemHoldId", "itemUid", "location", "counters", "schedule"});
        CapturedItem item;
        item.id = integer(value.at("id"), false);
        item.revision = integer(value.at("revision"), false);
        if (value.contains("itemHoldId"))
            item.hold = integer(value.at("itemHoldId"), false);
        item.definition = definition(value.at("itemUid"));
        const auto &location = value.at("location");
        fields(location, {"space", "position"});
        item.location.space = integer(location.at("space"), false);
        const auto &position = location.at("position");
        fields(position, {"x", "y"});
        item.location.x = integer(position.at("x"));
        item.location.y = integer(position.at("y"));
        if (const auto values = value.find("counters"); values != value.end()) {
            if (!values->is_object())
                malformed();
            item.counters.emplace();
            item.counters->reserve(values->size());
            for (const auto &[key, receipt] : values->items())
                item.counters->push_back(
                    {static_cast<DefinitionId>(record_key(key, UINT32_MAX)), counter(receipt)});
            std::ranges::sort(*item.counters, {}, &NamedCounter::uid);
        }
        if (const auto values = value.find("schedule"); values != value.end()) {
            if (!values->is_object())
                malformed();
            item.schedule.emplace();
            item.schedule->reserve(values->size());
            for (const auto &[key, receipt] : values->items()) {
                fields(receipt, {"remainingMs"});
                item.schedule->push_back({static_cast<DefinitionId>(record_key(key, UINT32_MAX)),
                                          integer(receipt.at("remainingMs"))});
            }
            std::ranges::sort(*item.schedule, {}, &NamedPhase::uid);
        }
        image.items.push_back(std::move(item));
    }
    for (const auto &value : array(source, "jobs")) {
        fields(value, {"id", "ownerItemId", "productionUid", "durationMs", "remainingMs"});
        image.jobs.push_back({integer(value.at("id"), false),
                              integer(value.at("ownerItemId"), false),
                              definition(value.at("productionUid")),
                              integer(value.at("durationMs")), integer(value.at("remainingMs"))});
    }
    if (const auto values = source.find("atmosphereBySpace"); values != source.end()) {
        if (!values->is_object())
            malformed();
        image.atmospheres.emplace();
        image.atmospheres->reserve(values->size());
        for (const auto &[key, value] : values->items()) {
            fields(value, {"atmosphereUid", "transition"});
            AtmosphereReceipt receipt{
                record_key(key, last_identity), definition(value.at("atmosphereUid")), {}};
            if (const auto transition = value.find("transition"); transition != value.end()) {
                fields(*transition, {"fromAtmosphereUid", "duration", "elapsed"});
                receipt.transition = AtmosphereTransitionReceipt{
                    definition(transition->at("fromAtmosphereUid")),
                    number(transition->at("duration")), number(transition->at("elapsed"))};
            }
            image.atmospheres->push_back(receipt);
        }
        // Array-index properties precede ordinary properties in JS record order.
        // UINT32_MAX itself belongs to the authored-order suffix.
        std::stable_sort(image.atmospheres->begin(), image.atmospheres->end(),
                         [](const auto &left, const auto &right) {
                             const bool left_index = left.space < UINT32_MAX;
                             const bool right_index = right.space < UINT32_MAX;
                             return left_index != right_index
                                        ? left_index
                                        : left_index && left.space < right.space;
                         });
    }
    return image;
}

enum class Role : std::uint8_t { item, revision, hold, space, job };
struct RoleEntry {
    Role role;
    std::size_t ordinal;
};
struct Address {
    Identity owner;
    DefinitionId creating;
    friend bool operator==(Address, Address) = default;
};
struct AddressHash {
    std::size_t operator()(Address value) const noexcept {
        return std::hash<Identity>{}(value.owner ^
                                     std::rotl(static_cast<Identity>(value.creating), 23));
    }
};
struct CellHash {
    std::size_t operator()(BoardLocation value) const noexcept {
        return std::hash<Identity>{}(value.space ^ std::rotl(value.x, 21) ^ std::rotl(value.y, 42));
    }
};
struct CellEntry {
    std::size_t first;
    std::size_t conflict = std::numeric_limits<std::size_t>::max();
};
struct Conflict {
    std::size_t first;
    std::vector<Identity> items;
};
template <typename T> const T &prepared(const Prepared<T> &value) {
    if (!value)
        invalid(value.error().message);
    return *value;
}
Json location(BoardLocation value) {
    return {{"space", value.space}, {"position", {{"x", value.x}, {"y", value.y}}}};
}
bool canonical(CounterReceipt value) noexcept {
    constexpr std::int32_t guard = 100'000'000;
    return value.value.units() >= -guard && value.value.units() <= guard &&
           !(value.bounds.present & 0xfcU) &&
           (!(value.bounds.present & CounterBounds::has_minimum) ||
            (value.bounds.minimum >= -guard && value.bounds.minimum <= guard)) &&
           (!(value.bounds.present & CounterBounds::has_maximum) ||
            (value.bounds.maximum >= -guard && value.bounds.maximum <= guard)) &&
           value.bounds.admits(value.value);
}

// A concrete cold model, not a native Runtime callback or a virtual read facade.
// Tables bind sparse identities to exact roles; graph colors share completed
// ancestry proofs without changing the first malformed path's failure order.
void check_world(const WorldImage &image, const Catalog &catalog) {
    std::unordered_map<Identity, RoleEntry> roles;
    const auto role = [&](Identity id, Role expected) -> std::optional<std::size_t> {
        const auto found = roles.find(id);
        if (found == roles.end() || found->second.role != expected)
            return {};
        return found->second.ordinal;
    };
    const auto own = [&](Identity id, Role kind, std::size_t ordinal) {
        if (!id || id > last_identity || !roles.emplace(id, RoleEntry{kind, ordinal}).second)
            invalid("Live runtime identities must be unique positive safe integers.");
    };
    for (std::size_t index = 0; index < image.items.size(); ++index) {
        const auto &item = image.items[index];
        if (!catalog.item(item.definition))
            throw Failure(FailureTag::item, {{"itemUid", item.definition}},
                          "Runtime Item definition is missing.");
        own(item.id, Role::item, index);
        own(item.revision, Role::revision, index);
        if (item.hold)
            own(item.hold, Role::hold, index);
    }
    bool home = false;
    std::unordered_set<Address, AddressHash> addresses;
    for (std::size_t index = 0; index < image.spaces.size(); ++index) {
        const auto &space = image.spaces[index];
        if (!space.owner && space.creating == catalog.startup().current_space.uid)
            home = true;
        own(space.id, Role::space, index);
        if (!catalog.space(space.creating) || !catalog.space(space.active))
            invalid("Runtime Space definition is missing.");
        if (!addresses.insert({space.owner, space.creating}).second)
            invalid("Runtime Space addresses must be unique.");
    }
    for (std::size_t index = 0; index < image.jobs.size(); ++index)
        own(image.jobs[index].id, Role::job, index);
    if (image.current && !home)
        invalid("Started world requires its canonical global home Space.");
    if (!image.current) {
        if (!image.spaces.empty() || !image.items.empty() || !image.jobs.empty() || image.previous)
            invalid("Only an empty unstarted world can omit current Space.");
    } else if (!role(image.current, Role::space))
        invalid("Current Space is not initialized.");
    if (image.previous && !role(image.previous, Role::space))
        invalid("Previous Space is not initialized.");

    std::vector<std::uint8_t> colors(image.spaces.size(), 0);
    std::vector<std::size_t> path;
    for (std::size_t first = 0; first < image.spaces.size(); ++first) {
        if (colors[first] == 2)
            continue;
        path.clear();
        auto next = first;
        while (colors[next] != 2) {
            if (colors[next] == 1)
                invalid("Inventory ownership contains a cycle.");
            colors[next] = 1;
            path.push_back(next);
            const auto owner = image.spaces[next].owner;
            if (!owner)
                break;
            const auto item = role(owner, Role::item);
            if (!item)
                invalid("Inventory Space owner is missing.");
            const auto parent = role(image.items[*item].location.space, Role::space);
            if (!parent)
                invalid("Item Space is not initialized.");
            next = *parent;
        }
        for (const auto visited : path)
            colors[visited] = 2;
    }

    auto issues = Json::array();
    for (const auto &item : image.items) {
        std::unordered_set<DefinitionId> seen_counters;
        if (item.counters)
            for (const auto &receipt : *item.counters) {
                const bool known = catalog.counter_reference(receipt.uid).found();
                if (!known || !canonical(receipt.state))
                    issues.push_back({{"type", "item:counter"},
                                      {"itemId", item.id},
                                      {"counterUid", receipt.uid},
                                      {"reason", known ? "invalid" : "unexpected"}});
                if (!seen_counters.insert(receipt.uid).second)
                    invalid("Counter receipt UID is duplicated.");
            }
        const auto &definition = *catalog.item(item.definition);
        const auto &timers = prepared(definition.intervals);
        bool invalid_phase = item.schedule && item.schedule->size() != timers.size();
        std::unordered_map<DefinitionId, const NamedPhase *> phases;
        if (item.schedule)
            for (const auto &phase : *item.schedule)
                if (!phases.emplace(phase.uid, &phase).second)
                    invalid_phase = true;
        for (const auto &timer : timers) {
            const auto uid = prepared(timer.uid);
            const auto period = prepared(timer.period_ms);
            if (period < 100 || period > last_identity)
                invalid("Interval period is outside its domain.");
            if (!item.schedule)
                continue;
            const auto found = phases.find(uid);
            if (found == phases.end() || !found->second->remaining_ms ||
                found->second->remaining_ms > period)
                invalid_phase = true;
        }
        const char *schedule_issue = nullptr;
        if (timers.empty() && item.schedule)
            schedule_issue = "unexpected-state";
        else if (!timers.empty() && !item.schedule)
            schedule_issue = "missing-state";
        else if (invalid_phase)
            schedule_issue = "invalid-phase";
        if (schedule_issue)
            issues.push_back(
                {{"type", "item:schedule"}, {"itemId", item.id}, {"reason", schedule_issue}});
    }
    std::unordered_set<Identity> seen_atmospheres;
    if (image.atmospheres)
        for (const auto &receipt : *image.atmospheres) {
            bool valid =
                role(receipt.space, Role::space).has_value() && catalog.atmosphere(receipt.target);
            if (receipt.transition) {
                const auto &transition = *receipt.transition;
                valid = valid && catalog.atmosphere(transition.from) &&
                        std::isfinite(transition.duration) && transition.duration > 0 &&
                        transition.duration <= 1440 && std::isfinite(transition.elapsed) &&
                        transition.elapsed >= 0 && transition.elapsed < transition.duration;
            }
            if (!valid)
                issues.push_back({{"type", "atmosphere:state"}, {"space", receipt.space}});
            if (!seen_atmospheres.insert(receipt.space).second)
                invalid("Atmosphere Space is duplicated.");
        }
    if (image.playlist &&
        std::ranges::find(catalog.playlists(), image.playlist) == catalog.playlists().end())
        issues.push_back({{"type", "music:playlist-missing"}, {"playlistUid", image.playlist}});
    std::unordered_set<Identity> job_owners;
    for (const auto &job : image.jobs) {
        const auto owner = role(job.owner, Role::item);
        if (!owner)
            issues.push_back(
                {{"type", "job:owner-missing"}, {"jobId", job.id}, {"ownerItemId", job.owner}});
        else if (!catalog.recipe(catalog.item_slot(image.items[*owner].definition), job.recipe))
            issues.push_back({{"type", "job:line-missing"},
                              {"jobId", job.id},
                              {"ownerItemId", job.owner},
                              {"productionUid", job.recipe}});
        if (!job_owners.insert(job.owner).second)
            invalid("Job owner has multiple active Jobs.");
        if (job.duration_ms > last_identity || job.remaining_ms > job.duration_ms)
            issues.push_back(
                {{"type", "job:time-invalid"},
                 {"jobId", job.id},
                 {"durationMs", job.duration_ms},
                 {"remainingMs", job.remaining_ms},
                 {"reason", job.duration_ms > last_identity ? "invalid-duration"
                                                            : "remaining-exceeds-duration"}});
    }

    std::unordered_map<BoardLocation, CellEntry, CellHash> cells;
    std::vector<Conflict> conflicts;
    for (std::size_t index = 0; index < image.items.size(); ++index) {
        const auto &item = image.items[index];
        const auto [cell, inserted] = cells.emplace(item.location, CellEntry{index});
        if (!inserted) {
            if (cell->second.conflict == std::numeric_limits<std::size_t>::max()) {
                cell->second.conflict = conflicts.size();
                conflicts.push_back(
                    {cell->second.first, {image.items[cell->second.first].id, item.id}});
            } else
                conflicts[cell->second.conflict].items.push_back(item.id);
        }
        const auto space = role(item.location.space, Role::space);
        if (!space)
            invalid("Item Space is not initialized.");
        const auto *geometry = catalog.space(image.spaces[*space].active);
        if (!geometry || !geometry->contains({item.location.x, item.location.y}))
            issues.push_back({{"type", "location:unavailable"},
                              {"itemId", item.id},
                              {"location", location(item.location)}});
    }
    std::ranges::sort(conflicts, {}, &Conflict::first);
    for (auto &conflict : conflicts)
        issues.push_back({{"type", "location:occupied"},
                          {"itemIds", std::move(conflict.items)},
                          {"location", location(image.items[conflict.first].location)}});
    if (!issues.empty())
        throw Failure(FailureTag::runtime, {{"result", {{"issues", std::move(issues)}}}},
                      "The Game runtime is invalid.");
}
} // namespace

AdmittedWorld WorldAdmission::world(WorldImage &&values, const Catalog &catalog) {
    check_world(values, catalog);
    return AdmittedWorld(catalog, std::move(values));
}

AdmittedCheckpoint WorldAdmission::checkpoint(const Json &source, const Catalog &catalog) {
    try {
        fields(source, {"sequence", "identityCursor", "random", "state"});
        const auto sequence = integer(source.at("sequence"));
        const auto cursor = integer(source.at("identityCursor"));
        const auto &random = array(source, "random");
        if (random.size() != 4)
            malformed();
        Random::Words words{};
        for (std::size_t index = 0; index < words.size(); ++index) {
            const auto word = integer(random.at(index));
            if (word > UINT32_MAX)
                malformed();
            words[index] = static_cast<std::uint32_t>(word);
        }
        static_cast<void>(Random(words));
        auto admitted = world(decode_world(source.at("state")), catalog);
        const auto issued = [&](Identity id) {
            if (!id || id > cursor)
                malformed();
        };
        const auto &values = admitted.values();
        for (const auto &space : values.spaces)
            issued(space.id);
        for (const auto &item : values.items) {
            issued(item.id);
            issued(item.revision);
            if (item.hold)
                issued(item.hold);
        }
        for (const auto &job : values.jobs)
            issued(job.id);
        return {std::move(admitted), cursor, sequence, words};
    } catch (const Json::exception &) {
        malformed();
    } catch (const std::invalid_argument &) {
        malformed();
    }
}
} // namespace serakki::next
