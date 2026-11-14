#include "game_config/schema/game_config.hpp"

#include "condition/service/compile_condition.hpp"

#include <algorithm>
#include <limits>
#include <stdexcept>
#include <utility>

namespace serakki {
namespace {

using Json = nlohmann::json;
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
                       std::shared_ptr<RuntimeMemory> memory)
    : memory_(require_memory(std::move(memory))), symbols_(require_symbols(std::move(symbols))),
      source_(std::move(source)), items_(memory_.get()), spaces_(memory_.get()),
      atmospheres_(memory_.get()), item_slots_(memory_.get()), space_slots_(memory_.get()),
      atmosphere_slots_(memory_.get()), counter_members_(memory_.get()),
      group_members_(memory_.get()), playlist_members_(memory_.get()) {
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
        if (const auto uid = music->find("defaultPlaylistUid"); uid != music->end())
            default_playlist_uid_ = identity(*symbols_, *uid);
    }
    home_instance_ =
        symbols_->intern(Json::array({"global", source_.at("start").at("currentSpaceUid")}).dump());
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
        for (const auto &condition : array_or_empty(*definition.source, "conditions")) {
            auto program = compile_condition(condition, *this, memory_.get());
            max_condition_depth_ = std::max(max_condition_depth_, program.max_depth);
            definition.conditions.push_back(std::move(program));
        }
    }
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
