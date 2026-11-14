#include "game_config/schema/game_config.hpp"

#include "condition/service/compile_condition.hpp"
#include "game_runtime/error/engine_error.hpp"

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

std::shared_ptr<SymbolTable> require_symbols(std::shared_ptr<SymbolTable> symbols) {
    if (!symbols)
        throw std::invalid_argument("GameConfig requires a symbol owner");
    return symbols;
}

Symbol identity(SymbolTable &symbols, const Json &value) {
    return symbols.intern(value.get_ref<const std::string &>());
}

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
    return value == source.end() ? empty : *value;
}

template <typename T, typename Read>
std::expected<T, ProgramDiagnostic> deferred(SymbolTable &symbols, Read read) {
    try {
        return read();
    } catch (const nlohmann::ordered_json::exception &error) {
        return std::unexpected{ProgramDiagnostic{symbols.intern(error.what())}};
    } catch (const std::invalid_argument &error) {
        return std::unexpected{ProgramDiagnostic{symbols.intern(error.what())}};
    }
}

const Json &field_or_null(const Json &source, const char *key) {
    static const Json missing;
    const auto value = source.find(key);
    return value == source.end() ? missing : *value;
}

std::uint64_t integer(const Json &value) {
    if (value.is_number_unsigned())
        return value.get<std::uint64_t>();
    if (value.is_number_integer() && value.get<std::int64_t>() >= 0)
        return static_cast<std::uint64_t>(value.get<std::int64_t>());
    throw std::invalid_argument("Expected a nonnegative integer");
}

Symbol optional_uid(const Json &source, const char *key, SymbolTable &symbols) {
    const auto value = source.find(key);
    return value == source.end() || value->is_null() ? Symbol{} : identity(symbols, *value);
}

Selector read_selector(const Json &source, SymbolTable &symbols) {
    const auto &type = source.at("type").get_ref<const std::string &>();
    if (type == "any")
        return {};
    if (type == "item")
        return {SelectorKind::item, identity(symbols, source.at("itemUid"))};
    if (type == "group")
        return {SelectorKind::group, identity(symbols, source.at("groupUid"))};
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

Production read_production(const Json &source, SymbolTable &symbols,
                           std::pmr::memory_resource *memory) {
    Production production{memory};
    const auto &lines = source.at("lines");
    if (!lines.is_array())
        throw std::invalid_argument("Production lines must be an array");
    production.lines.reserve(lines.size());
    for (const auto &value : lines) {
        auto &line = production.lines.emplace_back(memory);
        line.uid = identity(symbols, value.at("uid"));
        line.runtime_ms = integer(value.at("runtimeMs"));
        line.available = optional_uid(value, "available", symbols);
        line.run_while = optional_uid(value, "runWhile", symbols);
        line.visible = optional_uid(value, "visible", symbols);
        const auto &input = value.at("input");
        if (!input.is_array())
            throw std::invalid_argument("Production inputs must be an array");
        line.input.reserve(input.size());
        for (const auto &entry : input) {
            if (entry.at("type") != "materials")
                throw std::invalid_argument("Production input type is invalid");
            const auto &query = entry.at("query");
            line.input.push_back({{read_selector(query.at("selector"), symbols),
                                   read_distance(query.at("distance"))},
                                  integer(entry.at("quantity"))});
        }
        line.outcome = compile_outcome(field_or_null(value, "outcome"), symbols, memory);
    }
    return production;
}

std::pmr::vector<IntervalDefinition> read_intervals(const Json &source, SymbolTable &symbols,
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
        interval.uid =
            deferred<Symbol>(symbols, [&] { return identity(symbols, entry.at("uid")); });
        interval.interval_ms =
            deferred<std::uint64_t>(symbols, [&] { return integer(entry.at("intervalMs")); });
        interval.outcome = compile_outcome(entry, symbols, memory);
    }
    return intervals;
}

std::pmr::vector<InteractionRule> read_interactions(const Json &source, SymbolTable &symbols,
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
        rule.header = deferred<InteractionHeader>(symbols, [&] {
            const auto uid = identity(symbols, entry.at("uid"));
            const auto &on = entry.at("on").get_ref<const std::string &>();
            if (on != "apply" && on != "receive")
                throw std::invalid_argument("Interaction direction is invalid");
            return InteractionHeader{uid,
                                     on == "apply" ? InteractionOn::apply : InteractionOn::receive,
                                     read_selector(entry.at("selector"), symbols)};
        });
        if (const auto branch = entry.find("dragged"); branch != entry.end() && !branch->is_null())
            rule.dragged = compile_outcome(*branch, symbols, memory);
        if (const auto branch = entry.find("receiver"); branch != entry.end() && !branch->is_null())
            rule.receiver = compile_outcome(*branch, symbols, memory);
        interactions.push_back(std::move(rule));
    }
    return interactions;
}

std::pmr::vector<SpaceOccupant> read_board(const Json &source, SymbolTable &symbols,
                                           std::pmr::memory_resource *memory) {
    std::pmr::vector<SpaceOccupant> board{memory};
    const auto &entries = source.at("board");
    if (!entries.is_array())
        throw std::invalid_argument("Space initial Board must be an array");
    board.reserve(entries.size());
    for (const auto &cell : entries)
        board.push_back({{integer(cell.at("x")), integer(cell.at("y"))},
                         identity(symbols, cell.at("itemUid"))});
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

bool member(const std::pmr::vector<bool> &members, Symbol uid) noexcept {
    return uid.present() && uid.index < members.size() && members[uid.index];
}

std::uint32_t slot(const std::pmr::vector<std::uint32_t> &slots, Symbol uid) noexcept {
    return uid.present() && uid.index < slots.size() ? slots[uid.index] : absent_slot;
}

} // namespace

const ConditionProgram *ItemDefinition::condition(Symbol condition_uid) const noexcept {
    const auto found = std::ranges::find(conditions, condition_uid, &ConditionProgram::uid);
    return found == conditions.end() ? nullptr : &*found;
}

GameConfig::GameConfig(Json source, std::shared_ptr<SymbolTable> symbols,
                       std::shared_ptr<RuntimeMemory> memory) try
    : memory_(require_memory(std::move(memory))), symbols_(require_symbols(std::move(symbols))),
      source_(std::move(source)), items_(memory_.get()), spaces_(memory_.get()),
      atmospheres_(memory_.get()), item_slots_(memory_.get()), space_slots_(memory_.get()),
      atmosphere_slots_(memory_.get()), counter_members_(memory_.get()),
      group_members_(memory_.get()), playlist_members_(memory_.get()), start_(memory_.get()) {
    const auto &items = source_.at("items");
    if (!items.is_object())
        throw std::invalid_argument("Config Item catalog must be an object");
    items_.reserve(items.size());
    for (auto value = items.begin(); value != items.end(); ++value) {
        auto &definition = items_.emplace_back(memory_.get());
        definition.uid = symbols_->intern(value.key());
        definition.source = &value.value();
        for (const auto &group : array_or_empty(value.value(), "groups"))
            definition.groups.push_back(identity(*symbols_, group));
        for (const auto &counter : array_or_empty(value.value(), "counters")) {
            const CounterState state{counter_number(counter.at("initial")),
                                     optional_counter(counter, "min"),
                                     optional_counter(counter, "max")};
            if (!state.is_valid())
                throw std::invalid_argument("Initial Counter violates its bounds");
            definition.counters.push_back({identity(*symbols_, counter.at("uid")), state});
        }
    }
    const auto &spaces = source_.at("spaces");
    if (!spaces.is_array())
        throw std::invalid_argument("Config Space catalog must be an array");
    spaces_.reserve(spaces.size());
    for (const auto &value : spaces) {
        auto &definition = spaces_.emplace_back(memory_.get());
        definition.uid = identity(*symbols_, value.at("uid"));
        definition.global_instance =
            symbols_->intern(Json::array({"global", value.at("uid")}).dump());
        definition.board = deferred<std::pmr::vector<SpaceOccupant>>(
            *symbols_, [&] { return read_board(value, *symbols_, memory_.get()); });
        definition.width = value.at("width").get<std::uint64_t>();
        definition.height = value.at("height").get<std::uint64_t>();
        if (definition.width == 0 || definition.width > BoardGeometry::max_side ||
            definition.height == 0 || definition.height > BoardGeometry::max_side)
            throw std::invalid_argument("Space dimensions must be between 1 and 64");
        if (const auto atmosphere = value.find("atmosphereUid"); atmosphere != value.end())
            definition.atmosphere_uid = identity(*symbols_, *atmosphere);
        for (const auto &cell : array_or_empty(value, "mask")) {
            const Position position{cell.at("x").get<std::uint64_t>(),
                                    cell.at("y").get<std::uint64_t>()};
            if (!definition.geometry().is_cell(position))
                throw std::invalid_argument("Space mask contains an invalid or repeated cell");
            definition.mask.push_back(position);
        }
        if (definition.mask.size() == definition.width * definition.height)
            throw std::invalid_argument("Space must retain an enabled cell");
    }
    const auto &atmospheres = array_or_empty(source_, "atmospheres");
    atmospheres_.reserve(atmospheres.size());
    for (const auto &value : atmospheres) {
        auto &definition = atmospheres_.emplace_back(memory_.get());
        definition.uid = identity(*symbols_, value.at("uid"));
        for (const auto &phase : value.at("lighting").at("phases"))
            definition.phases.push_back(
                {identity(*symbols_, phase.at("uid")), game_time(phase.at("time"))});
    }
    for (const auto &counter : source_.at("counters"))
        identity(*symbols_, counter.at("uid"));
    for (const auto &group : source_.at("groups"))
        identity(*symbols_, group.at("uid"));
    if (const auto music = source_.find("music"); music != source_.end() && !music->is_null()) {
        for (const auto &[uid, unused] : music->at("playlists").items()) {
            (void)unused;
            symbols_->intern(uid);
        }
        if (const auto uid = music->find("defaultPlaylistUid");
            uid != music->end() && !uid->is_null())
            default_playlist_uid_ = identity(*symbols_, *uid);
    }
    const auto &startup = source_.at("start");
    start_.current_space_uid = identity(*symbols_, startup.at("currentSpaceUid"));
    start_.current_space_instance =
        symbols_->intern(Json::array({"global", startup.at("currentSpaceUid")}).dump());
    start_.time = deferred<GameTime>(*symbols_, [&] { return game_time(startup.at("time")); });
    start_.initial_space_uids = deferred<std::pmr::vector<Symbol>>(*symbols_, [&] {
        std::pmr::vector<Symbol> uids{memory_.get()};
        const auto &initial = startup.at("initialSpaceUids");
        if (!initial.is_array())
            throw std::invalid_argument("Initial Space UIDs must be an array");
        uids.reserve(initial.size());
        for (const auto &uid : initial)
            uids.push_back(identity(*symbols_, uid));
        return uids;
    });
    // All catalogs exist before programs resolve references. Programs may intern
    // absent authored references; catalog bounds keep those Symbols absent from indexes.
    const auto count = symbols_->size();
    item_slots_.resize(count, absent_slot);
    space_slots_.resize(count, absent_slot);
    atmosphere_slots_.resize(count, absent_slot);
    counter_members_.resize(count);
    group_members_.resize(count);
    playlist_members_.resize(count);
    for (std::size_t index = 0; index < items_.size(); ++index)
        item_slots_[items_[index].uid.index] = index_of(index);
    for (std::size_t index = 0; index < spaces_.size(); ++index)
        space_slots_[spaces_[index].uid.index] = index_of(index);
    for (std::size_t index = 0; index < atmospheres_.size(); ++index)
        atmosphere_slots_[atmospheres_[index].uid.index] = index_of(index);
    for (const auto &counter : source_.at("counters"))
        counter_members_[identity(*symbols_, counter.at("uid")).index] = true;
    for (const auto &group : source_.at("groups"))
        group_members_[identity(*symbols_, group.at("uid")).index] = true;
    if (const auto music = source_.find("music"); music != source_.end() && !music->is_null()) {
        for (const auto &[uid, unused] : music->at("playlists").items()) {
            (void)unused;
            playlist_members_[symbols_->intern(uid).index] = true;
        }
    }
    for (auto &definition : items_) {
        const auto &authored = *definition.source;
        if (const auto production = authored.find("production");
            production != authored.end() && !production->is_null())
            definition.production = read_production(*production, *symbols_, memory_.get());
        definition.intervals = deferred<std::pmr::vector<IntervalDefinition>>(
            *symbols_, [&] { return read_intervals(authored, *symbols_, memory_.get()); });
        definition.interactions = deferred<std::pmr::vector<InteractionRule>>(
            *symbols_, [&] { return read_interactions(authored, *symbols_, memory_.get()); });
        definition.ui = deferred<ItemUi>(*symbols_, [&] { return read_ui(authored); });
        definition.trigger =
            deferred<ItemTrigger>(*symbols_, [&] { return read_trigger(authored); });
        for (const auto &condition : array_or_empty(authored, "conditions")) {
            auto program = compile_condition(condition, *this, memory_.get());
            max_condition_depth_ = std::max(max_condition_depth_, program.max_depth);
            definition.conditions.push_back(std::move(program));
        }
    }
} catch (const Json::exception &error) {
    throw EngineError{ErrorCode::invalid_runtime, error.what()};
} catch (const std::invalid_argument &error) {
    throw EngineError{ErrorCode::invalid_runtime, error.what()};
}

const ItemDefinition *GameConfig::item(Symbol uid) const noexcept {
    const auto index = slot(item_slots_, uid);
    return index == absent_slot ? nullptr : &items_[index];
}
const SpaceDefinition *GameConfig::space(Symbol uid) const noexcept {
    const auto index = slot(space_slots_, uid);
    return index == absent_slot ? nullptr : &spaces_[index];
}
const AtmosphereDefinition *GameConfig::atmosphere(Symbol uid) const noexcept {
    const auto index = slot(atmosphere_slots_, uid);
    return index == absent_slot ? nullptr : &atmospheres_[index];
}
bool GameConfig::has_counter(Symbol uid) const noexcept { return member(counter_members_, uid); }
bool GameConfig::has_group(Symbol uid) const noexcept { return member(group_members_, uid); }
bool GameConfig::has_playlist(Symbol uid) const noexcept { return member(playlist_members_, uid); }

} // namespace serakki
