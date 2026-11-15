#include "game_config/schema/game_config.hpp"

#include "condition/service/compile_condition.hpp"
#include "engine_symbol/service/read_symbol.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "runtime_id/service/read_runtime_id.hpp"
#include "runtime_memory/service/runtime_memory.hpp"

#include <algorithm>
#include <limits>
#include <stdexcept>
#include <string_view>
#include <utility>

namespace serakki {
namespace {

using Json = nlohmann::ordered_json;
constexpr auto absent_slot = std::numeric_limits<std::uint32_t>::max();

std::shared_ptr<RuntimeMemory> require_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory)
        throw std::invalid_argument("GameConfig requires a memory owner");
    return memory;
}

Symbol identity(const Json &value) { return read_author_uid(value); }

std::uint32_t index_of(std::size_t index) {
    if (index >= absent_slot)
        throw std::length_error("Prepared definition capacity exhausted");
    return static_cast<std::uint32_t>(index);
}

CounterNumber counter_number(const Json &value) {
    auto number = CounterNumber::from_number(value.get<double>());
    if (!number)
        throw std::invalid_argument("Initial Counter is outside the canonical numeric range");
    return *number;
}

std::optional<CounterNumber> optional_counter(const Json &source, const char *key) {
    const auto value = source.find(key);
    return value == source.end() ? std::nullopt : std::optional{counter_number(*value)};
}

GameTime game_time(const Json &value) {
    auto time = GameTime::from_minutes(value.get<double>());
    if (!time)
        throw std::invalid_argument("Atmosphere phase time is outside the canonical clock");
    return *time;
}

const Json &array_or_empty(const Json &source, const char *key) {
    static const Json empty = Json::array();
    const auto value = source.find(key);
    if (value == source.end())
        return empty;
    if (!value->is_array())
        throw std::invalid_argument("Functional collection must be an array.");
    return *value;
}

template <typename T, typename Read> std::expected<T, ProgramDiagnostic> deferred(Read read) {
    try {
        return read();
    } catch (const nlohmann::ordered_json::exception &error) {
        return std::unexpected{ProgramDiagnostic{"Invalid functional Config operand."}};
    } catch (const std::invalid_argument &error) {
        return std::unexpected{ProgramDiagnostic{"Invalid functional Config operand."}};
    }
}

const Json &field_or_null(const Json &source, const char *key) {
    static const Json missing;
    const auto value = source.find(key);
    return value == source.end() ? missing : *value;
}

std::uint64_t integer(const Json &value) { return read_runtime_id(value, true); }

Symbol optional_uid(const Json &source, const char *key) {
    const auto value = source.find(key);
    return value == source.end() || value->is_null() ? Symbol{} : identity(*value);
}

Selector read_selector(const Json &source) {
    const auto &type = source.at("type").get_ref<const std::string &>();
    if (type == "any")
        return {};
    if (type == "item")
        return {SelectorKind::item, identity(source.at("itemUid"))};
    if (type == "group")
        return {SelectorKind::group, identity(source.at("groupUid"))};
    throw std::invalid_argument("Selector type is invalid");
}

QueryDistance read_distance(const Json &value) {
    const auto &type = value.get_ref<const std::string &>();
    if (type == "any")
        return QueryDistance::any;
    if (type == "self")
        return QueryDistance::self;
    if (type == "close")
        return QueryDistance::close;
    if (type == "near-close")
        return QueryDistance::near_close;
    if (type == "near")
        return QueryDistance::near;
    if (type == "far")
        return QueryDistance::far;
    throw std::invalid_argument("Material input requires a Board distance");
}

Production read_production(const Json &source, std::pmr::memory_resource *memory) {
    Production production{memory};
    const auto &lines = source.at("lines");
    if (!lines.is_array())
        throw std::invalid_argument("Production lines must be an array");
    production.lines.reserve(lines.size());
    for (const auto &value : lines) {
        auto &line = production.lines.emplace_back(memory);
        line.uid = identity(value.at("uid"));
        line.runtime_ms = integer(value.at("runtimeMs"));
        line.available = optional_uid(value, "available");
        line.run_while = optional_uid(value, "runWhile");
        line.visible = optional_uid(value, "visible");
        const auto &input = value.at("input");
        if (!input.is_array())
            throw std::invalid_argument("Production inputs must be an array");
        line.input.reserve(input.size());
        for (const auto &entry : input) {
            if (entry.at("type") != "materials")
                throw std::invalid_argument("Production input type is invalid");
            const auto &query = entry.at("query");
            line.input.push_back(
                {{read_selector(query.at("selector")), read_distance(query.at("distance"))},
                 integer(entry.at("quantity"))});
        }
        line.outcome = compile_outcome(field_or_null(value, "outcome"), memory);
    }
    return production;
}

std::pmr::vector<IntervalDefinition> read_intervals(const Json &source,
                                                    std::pmr::memory_resource *memory) {
    std::pmr::vector<IntervalDefinition> intervals{memory};
    const auto value = source.find("interval");
    if (value == source.end())
        return intervals;
    if (!value->is_array())
        throw std::invalid_argument("Interval definitions must be an array");
    intervals.reserve(value->size());
    for (const auto &entry : *value) {
        auto &interval = intervals.emplace_back(memory);
        interval.uid = deferred<Symbol>([&] { return identity(entry.at("uid")); });
        interval.interval_ms =
            deferred<std::uint64_t>([&] { return integer(entry.at("intervalMs")); });
        interval.outcome = compile_outcome(entry, memory);
    }
    return intervals;
}

std::pmr::vector<InteractionRule> read_interactions(const Json &source,
                                                    std::pmr::memory_resource *memory) {
    std::pmr::vector<InteractionRule> interactions{memory};
    const auto value = source.find("interactions");
    if (value == source.end())
        return interactions;
    if (!value->is_array())
        throw std::invalid_argument("Interaction definitions must be an array");
    interactions.reserve(value->size());
    for (const auto &entry : *value) {
        InteractionRule rule;
        rule.header = deferred<InteractionHeader>([&] {
            const auto uid = identity(entry.at("uid"));
            const auto &on = entry.at("on").get_ref<const std::string &>();
            if (on != "apply" && on != "receive")
                throw std::invalid_argument("Interaction direction is invalid");
            return InteractionHeader{uid,
                                     on == "apply" ? InteractionOn::apply : InteractionOn::receive,
                                     read_selector(entry.at("selector"))};
        });
        if (const auto branch = entry.find("dragged"); branch != entry.end() && !branch->is_null())
            rule.dragged = compile_outcome(*branch, memory);
        if (const auto branch = entry.find("receiver"); branch != entry.end() && !branch->is_null())
            rule.receiver = compile_outcome(*branch, memory);
        interactions.push_back(std::move(rule));
    }
    return interactions;
}

std::pmr::vector<SpaceOccupant> read_board(const Json &source, std::pmr::memory_resource *memory) {
    std::pmr::vector<SpaceOccupant> board{memory};
    const auto &entries = source.at("board");
    if (!entries.is_array())
        throw std::invalid_argument("Space initial Board must be an array");
    board.reserve(entries.size());
    for (const auto &cell : entries)
        board.push_back(
            {{integer(cell.at("x")), integer(cell.at("y"))}, identity(cell.at("itemUid"))});
    return board;
}

ItemUi read_ui(const Json &source) {
    const auto &value = source.at("ui").get_ref<const std::string &>();
    if (value == "detail")
        return ItemUi::detail;
    if (value == "action")
        return ItemUi::action;
    if (value == "production")
        return ItemUi::production;
    throw std::invalid_argument("Item UI is invalid");
}

ItemTrigger read_trigger(const Json &source) {
    const auto &value = source.at("trigger").get_ref<const std::string &>();
    if (value == "open")
        return ItemTrigger::open;
    if (value == "action")
        return ItemTrigger::action;
    throw std::invalid_argument("Item trigger is invalid");
}

} // namespace

const ConditionProgram *ItemDefinition::condition(Symbol condition_uid) const noexcept {
    const auto found = std::ranges::find(conditions, condition_uid, &ConditionProgram::uid);
    return found == conditions.end() ? nullptr : &*found;
}

GameConfig::GameConfig(Json source, std::shared_ptr<RuntimeMemory> memory) try
    : memory_(require_memory(std::move(memory))), items_(memory_.get()), spaces_(memory_.get()),
      atmospheres_(memory_.get()), item_slots_(memory_.get()), space_slots_(memory_.get()),
      atmosphere_slots_(memory_.get()), counter_members_(memory_.get()),
      group_members_(memory_.get()), playlist_members_(memory_.get()), start_(memory_.get()) {
    std::pmr::unordered_set<std::uint32_t> owned{memory_.get()};
    const auto admit_owned = [&](Symbol uid) {
        if (!owned.insert(uid.value).second)
            throw std::invalid_argument("Owned AuthorUID definitions must be globally unique.");
    };
    const auto &items = source.at("items");
    if (!items.is_object())
        throw std::invalid_argument("Functional Item catalog must be an object.");
    std::pmr::vector<const Json *> authored_items{memory_.get()};
    items_.reserve(items.size());
    authored_items.reserve(items.size());
    for (auto value = items.begin(); value != items.end(); ++value) {
        auto &definition = items_.emplace_back(memory_.get());
        definition.uid = read_author_key(value.key());
        admit_owned(definition.uid);
        if (const auto uid = value->find("uid");
            uid != value->end() && identity(*uid) != definition.uid)
            throw std::invalid_argument("Item record key and UID differ.");
        item_slots_.emplace(definition.uid.value, index_of(items_.size() - 1));
        authored_items.push_back(&value.value());
        for (const auto &group : array_or_empty(value.value(), "groups"))
            definition.groups.push_back(identity(group));
        for (const auto &counter : array_or_empty(value.value(), "counters")) {
            const CounterState state{counter_number(counter.at("initial")),
                                     optional_counter(counter, "min"),
                                     optional_counter(counter, "max")};
            if (!state.is_valid())
                throw std::invalid_argument("Initial Counter violates its bounds.");
            definition.counters.push_back({identity(counter.at("uid")), state});
        }
    }
    const auto &spaces = source.at("spaces");
    if (!spaces.is_array())
        throw std::invalid_argument("Functional Spaces must be an array.");
    spaces_.reserve(spaces.size());
    for (const auto &value : spaces) {
        auto &definition = spaces_.emplace_back(memory_.get());
        definition.uid = identity(value.at("uid"));
        admit_owned(definition.uid);
        space_slots_.emplace(definition.uid.value, index_of(spaces_.size() - 1));
        definition.width = integer(value.at("width"));
        definition.height = integer(value.at("height"));
        if (definition.width == 0 || definition.width > BoardGeometry::max_side ||
            definition.height == 0 || definition.height > BoardGeometry::max_side)
            throw std::invalid_argument("Space dimensions must be between 1 and 64.");
        definition.atmosphere_uid = optional_uid(value, "atmosphereUid");
        for (const auto &cell : array_or_empty(value, "mask")) {
            const Position position{integer(cell.at("x")), integer(cell.at("y"))};
            if (!definition.geometry().is_cell(position))
                throw std::invalid_argument("Space mask is invalid.");
            definition.mask.push_back(position);
        }
        if (definition.mask.size() == definition.width * definition.height)
            throw std::invalid_argument("Space must retain an enabled cell.");
        definition.board = deferred<std::pmr::vector<SpaceOccupant>>(
            [&] { return read_board(value, memory_.get()); });
    }
    for (const auto &value : array_or_empty(source, "atmospheres")) {
        auto &definition = atmospheres_.emplace_back(memory_.get());
        definition.uid = identity(value.at("uid"));
        admit_owned(definition.uid);
        atmosphere_slots_.emplace(definition.uid.value, index_of(atmospheres_.size() - 1));
        for (const auto &phase : value.at("lighting").at("phases")) {
            const auto uid = identity(phase.at("uid"));
            admit_owned(uid);
            definition.phases.push_back({uid, game_time(phase.at("time"))});
        }
    }
    for (const auto &counter : array_or_empty(source, "counters")) {
        const auto uid = identity(counter.at("uid"));
        admit_owned(uid);
        counter_members_.insert(uid.value);
    }
    for (const auto &group : array_or_empty(source, "groups")) {
        const auto uid = identity(group.at("uid"));
        admit_owned(uid);
        group_members_.insert(uid.value);
    }
    if (const auto music = source.find("music"); music != source.end() && !music->is_null()) {
        for (const auto &[key, ignored] : music->at("playlists").items()) {
            static_cast<void>(ignored);
            const auto uid = read_author_key(key);
            admit_owned(uid);
            playlist_members_.insert(uid.value);
        }
        default_playlist_uid_ = optional_uid(*music, "defaultPlaylistUid");
    }
    const auto &startup = source.at("start");
    start_.current_space_uid = identity(startup.at("currentSpaceUid"));
    start_.time = deferred<GameTime>([&] { return game_time(startup.at("time")); });
    std::pmr::vector<Symbol> initial{memory_.get()};
    std::pmr::unordered_set<std::uint32_t> seen{memory_.get()};
    for (const auto &value : array_or_empty(startup, "initialSpaceUids")) {
        const auto uid = identity(value);
        if (!space(uid) || !seen.insert(uid.value).second)
            throw std::invalid_argument("Initial Space UIDs are invalid or repeated.");
        initial.push_back(uid);
    }
    if (!seen.contains(start_.current_space_uid.value))
        throw std::invalid_argument("Current Space UID must be among initial Spaces.");
    start_.initial_space_uids = std::move(initial);
    for (std::size_t index = 0; index < items_.size(); ++index) {
        auto &definition = items_[index];
        const auto &authored = *authored_items[index];
        if (const auto production = authored.find("production");
            production != authored.end() && !production->is_null()) {
            definition.production = read_production(*production, memory_.get());
            for (const auto &line : definition.production->lines)
                admit_owned(line.uid);
        }
        definition.intervals = deferred<std::pmr::vector<IntervalDefinition>>(
            [&] { return read_intervals(authored, memory_.get()); });
        if (definition.intervals)
            for (const auto &entry : *definition.intervals)
                if (entry.uid)
                    admit_owned(*entry.uid);
        definition.interactions = deferred<std::pmr::vector<InteractionRule>>(
            [&] { return read_interactions(authored, memory_.get()); });
        if (definition.interactions)
            for (const auto &entry : *definition.interactions)
                if (entry.header)
                    admit_owned(entry.header->uid);
        definition.ui = deferred<ItemUi>([&] { return read_ui(authored); });
        definition.trigger = deferred<ItemTrigger>([&] { return read_trigger(authored); });
        for (const auto &condition : array_or_empty(authored, "conditions")) {
            admit_owned(identity(condition.at("uid")));
            std::pmr::vector<const Json *> pending{memory_.get()};
            pending.push_back(&condition.at("root"));
            while (!pending.empty()) {
                const auto &node = *pending.back();
                pending.pop_back();
                if (node.at("type") == "group") {
                    admit_owned(identity(node.at("uid")));
                    for (const auto &child : node.at("children"))
                        pending.push_back(&child);
                }
            }
            auto program = compile_condition(condition, *this, memory_.get());
            max_condition_depth_ = std::max(max_condition_depth_, program.max_depth);
            definition.conditions.push_back(std::move(program));
        }
    }
} catch (const Json::exception &) {
    throw EngineError{ErrorCode::invalid_runtime, "Invalid functional Config shape."};
} catch (const std::invalid_argument &error) {
    throw EngineError{ErrorCode::invalid_runtime, error.what()};
}

const ItemDefinition *GameConfig::item(Symbol uid) const noexcept {
    const auto found = item_slots_.find(uid.value);
    return found == item_slots_.end() ? nullptr : &items_[found->second];
}
const SpaceDefinition *GameConfig::space(Symbol uid) const noexcept {
    const auto found = space_slots_.find(uid.value);
    return found == space_slots_.end() ? nullptr : &spaces_[found->second];
}
const AtmosphereDefinition *GameConfig::atmosphere(Symbol uid) const noexcept {
    const auto found = atmosphere_slots_.find(uid.value);
    return found == atmosphere_slots_.end() ? nullptr : &atmospheres_[found->second];
}
bool GameConfig::has_counter(Symbol uid) const noexcept {
    return counter_members_.contains(uid.value);
}
bool GameConfig::has_group(Symbol uid) const noexcept { return group_members_.contains(uid.value); }
bool GameConfig::has_playlist(Symbol uid) const noexcept {
    return playlist_members_.contains(uid.value);
}
} // namespace serakki
