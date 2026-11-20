// long-file: 347 lines; one owner: configuration compilation, whose single pass shares one ownership set and one refusal precedence.
#include "config/service/config.hpp"

#include "config/fn/lower_condition.hpp"
#include "failure/constant/failure_code.hpp"
#include "numeric/constant/safe_integer.hpp"

#include <algorithm>
#include <boost/unordered/unordered_flat_set.hpp>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        template <class Effect> bool weighted(const std::vector<config::Choice<Effect>> &sets) {
            return std::ranges::all_of(sets, [](const auto &choice) {
                return std::visit([](const auto &entry) { return entry.weight >= 1; }, choice);
            });
        }

        // Weighted sets admit only positive weights; every other plan fault is deferred.
        bool plan_weights(const config::OutcomePlan &plan) {
            const auto *set = std::get_if<config::RollSetPlan<config::Outcome>>(&plan);
            return !set || weighted(set->sets);
        }
        bool plan_weights(const config::Interval &interval) {
            const auto *set = std::get_if<config::IntervalRollSet>(&interval);
            return !set || weighted(set->sets);
        }
        bool plan_weights(const config::Branch &branch) {
            const auto *set = std::get_if<config::BranchRollSet>(&branch);
            return !set || weighted(set->sets);
        }

        Uid interval_uid(const config::Interval &interval) {
            return std::visit([](const auto &entry) { return entry.uid; }, interval);
        }
        std::uint64_t interval_period(const config::Interval &interval) {
            return std::visit([](const auto &entry) { return entry.interval_ms; }, interval);
        }

        // A selector names a definition by a nonzero UID.
        template <class Selector> bool selector_admitted(const Selector &selector) {
            return std::visit(
                [](const auto &entry) {
                    using Entry = std::remove_cvref_t<decltype(entry)>;
                    if constexpr (std::is_same_v<Entry, config::ItemSelector>)
                        return entry.item_uid != 0;
                    else if constexpr (std::is_same_v<Entry, config::GroupSelector>)
                        return entry.group_uid != 0;
                    else
                        return true;
                },
                selector
            );
        }

        // Condition rules name definitions by nonzero UIDs and bound ranges by
        // safe-integer counts; any other value refuses the configuration.
        bool rules_admitted(const config::ConditionNode &node) {
            return std::visit(
                [](const auto &entry) {
                    using Node = std::remove_cvref_t<decltype(entry)>;
                    if constexpr (std::is_same_v<Node, config::HasCounterRule> || std::is_same_v<Node, config::CounterRule>)
                        return entry.counter_uid != 0;
                    else if constexpr (std::is_same_v<Node, config::InSpaceRule>)
                        return entry.space_uid != 0;
                    else if constexpr (std::is_same_v<Node, config::PatternRule>)
                        return std::ranges::all_of(entry.cells, [](const auto &cell) { return selector_admitted(cell.expect); });
                    else if constexpr (std::is_same_v<Node, config::RangeRule>)
                        return selector_admitted(entry.query.selector) && entry.min.value_or(0) <= safe_integer &&
                               entry.max.value_or(0) <= safe_integer;
                    else if constexpr (std::is_same_v<Node, config::AtmospherePhaseRule>) {
                        const auto *named = std::get_if<config::NamedSpace>(&entry.space);
                        return entry.atmosphere_uid != 0 && entry.phase_uid.value_or(1) != 0 &&
                               (!named || named->space_uid != 0);
                    } else if constexpr (std::is_same_v<Node, config::ConditionGroup>)
                        return std::ranges::all_of(entry.children, rules_admitted);
                    else
                        return true;
                },
                static_cast<const config::ConditionNode::variant_type &>(node)
            );
        }

        void group_uids(const config::ConditionNode &node, std::vector<Uid> &uids) {
            if (const auto *group = std::get_if<config::ConditionGroup>(&node)) {
                uids.push_back(group->uid);
                for (const auto &child : group->children)
                    group_uids(child, uids);
            }
        }
    } // namespace

    // One cold pass: Items and their default Counters, Spaces, Atmospheres,
    // Counter and Group definitions, playlists, the start, then each Item's Lines,
    // intervals, interactions and Conditions. The first fault decides the refusal
    // code; within a collection every outcome plan is lowered before any UID is
    // owned, so a weight fault outranks a duplicate UID there.
    struct Config::Compilation {
        Config &config;
        boost::unordered_flat_set<Uid> owned;

        bool own(Uid uid) {
            return uid != 0 && owned.insert(uid).second;
        }

        static void declare(Index &index, Uid uid) {
            index.emplace(uid, static_cast<std::uint32_t>(index.size()));
        }

        std::optional<std::uint32_t> definitions() {
            const auto &source = config.source_;
            for (const auto &[key, item] : source.items.entries) {
                ItemDefinition definition;
                definition.uid = key;
                definition.source = &item;
                if (!own(key) || item.uid != key)
                    return invalid_runtime;
                for (const auto uid : item.groups.value_or(std::vector<Uid>{}))
                    if (uid == 0)
                        return invalid_runtime;
                for (const auto &counter : item.counters.value_or(std::vector<config::InitialCounter>{})) {
                    const auto value = CounterValue::admit(counter.initial);
                    DefaultCounter row{counter.uid, value.value_or(CounterValue{}), {}};
                    for (const auto &[bound, units, present] :
                         {std::tuple{counter.min, &row.bounds.minimum, &row.bounds.has_minimum},
                          std::tuple{counter.max, &row.bounds.maximum, &row.bounds.has_maximum}})
                        if (bound) {
                            const auto admitted = CounterValue::admit(*bound);
                            if (!admitted)
                                return invalid_runtime;
                            *units = admitted->units;
                            *present = true;
                        }
                    if (!value || counter.uid == 0 || !row.bounds.admits(*value))
                        return invalid_runtime;
                    definition.counters.push_back(row);
                }
                std::ranges::stable_sort(definition.counters, {}, &DefaultCounter::uid);
                std::vector<DefaultCounter> distinct;
                for (const auto &row : definition.counters) {
                    if (!distinct.empty() && distinct.back().uid == row.uid)
                        distinct.back() = row;
                    else
                        distinct.push_back(row);
                }
                definition.counters = std::move(distinct);
                for (const auto uid : item.groups.value_or(std::vector<Uid>{}))
                    config.authored_members_[uid].push_back(static_cast<std::uint32_t>(config.items_.size()));
                config.items_index_.emplace(key, static_cast<std::uint32_t>(config.items_.size()));
                config.items_.push_back(std::move(definition));
            }
            for (const auto &space : source.spaces) {
                SpaceDefinition definition;
                definition.uid = space.uid;
                definition.source = &space;
                if (!own(space.uid) || space.width == 0 || space.width > 64 || space.height == 0 ||
                    space.height > 64 || space.atmosphere_uid == 0)
                    return invalid_runtime;
                definition.width = static_cast<std::uint8_t>(space.width);
                definition.height = static_cast<std::uint8_t>(space.height);
                definition.atmosphere_uid = space.atmosphere_uid;
                const auto row = space.width == 64 ? ~std::uint64_t{0} : (std::uint64_t{1} << space.width) - 1;
                std::fill_n(definition.enabled.begin(), space.height, row);
                // A mask cell must be enabled when it is masked, so a repeated cell is refused.
                for (const auto &cell : space.mask) {
                    if (!definition.enabled_cell(cell.x, cell.y))
                        return invalid_runtime;
                    definition.enabled[cell.y] &= ~(std::uint64_t{1} << cell.x);
                }
                if (space.mask.size() == std::size_t{space.width} * space.height)
                    return invalid_runtime;
                for (const auto &cell : space.board)
                    definition.board.push_back({cell.x, cell.y, cell.item_uid, absent_slot});
                config.spaces_index_.emplace(space.uid, static_cast<std::uint32_t>(config.spaces_.size()));
                config.spaces_.push_back(std::move(definition));
            }
            for (const auto &atmosphere : source.atmospheres) {
                if (!own(atmosphere.uid))
                    return invalid_runtime;
                AtmosphereDefinition definition{atmosphere.uid, {}};
                for (const auto &phase : atmosphere.lighting.phases) {
                    const auto time = GameTime::admit(phase.time);
                    if (!own(phase.uid) || !time)
                        return invalid_runtime;
                    definition.phases.push_back({phase.uid, *time});
                }
                declare(config.atmospheres_index_, atmosphere.uid);
                config.atmospheres_.push_back(std::move(definition));
            }
            for (const auto &row : source.counters) {
                if (!own(row.uid))
                    return invalid_runtime;
                declare(config.counters_index_, row.uid);
            }
            for (const auto &row : source.groups) {
                if (!own(row.uid))
                    return invalid_runtime;
                declare(config.groups_index_, row.uid);
            }
            if (source.music) {
                for (const auto &[uid, playlist] : source.music->playlists.entries) {
                    if (!own(uid))
                        return invalid_runtime;
                    declare(config.playlists_index_, uid);
                }
                if (source.music->default_playlist_uid) {
                    if (*source.music->default_playlist_uid == 0)
                        return invalid_runtime;
                    config.default_playlist_uid_ = *source.music->default_playlist_uid;
                }
            }
            auto &startup = config.startup_;
            startup.current_space_uid = source.start.current_space_uid;
            startup.current_space = find(config.spaces_index_, startup.current_space_uid);
            startup.time = GameTime::admit(source.start.time);
            if (startup.current_space_uid == 0)
                return invalid_runtime;
            for (const auto uid : source.start.initial_space_uids) {
                const auto slot = find(config.spaces_index_, uid);
                if (slot == absent_slot || std::ranges::contains(startup.initial_spaces, slot))
                    return invalid_runtime;
                startup.initial_spaces.push_back(slot);
            }
            if (!std::ranges::contains(startup.initial_spaces, startup.current_space))
                return invalid_runtime;
            return behaviors();
        }

        std::optional<std::uint32_t> behaviors() {
            for (std::uint32_t slot = 0; slot < config.items_.size(); ++slot) {
                auto &definition = config.items_[slot];
                const auto &item = *definition.source;
                if (item.production) {
                    for (const auto &line : item.production->lines) {
                        const bool references_admitted =
                            line.uid != 0 && line.available.value_or(1) != 0 && line.run_while.value_or(1) != 0 &&
                            line.visible.value_or(1) != 0 && line.runtime_ms <= safe_integer &&
                            std::ranges::all_of(line.input, [](const auto &material) {
                                return selector_admitted(material.query.selector) && material.quantity <= safe_integer;
                            });
                        if (!references_admitted)
                            return invalid_runtime;
                        if (!plan_weights(line.outcome))
                            return invalid_message;
                        config.recipes_index_.emplace(line.uid, static_cast<std::uint32_t>(config.recipes_.size()));
                        config.recipes_.push_back({line.uid, slot, line.run_while.value_or(0), &line});
                    }
                    for (const auto &line : item.production->lines)
                        if (!own(line.uid))
                            return invalid_runtime;
                }
                // A collection lowers all its plans before its UIDs are owned.
                const auto intervals = item.interval.value_or(std::vector<config::Interval>{});
                if (!std::ranges::all_of(intervals, [](const auto &interval) { return plan_weights(interval); }))
                    return invalid_message;
                for (const auto &interval : intervals) {
                    // An interval without a UID is a deferred fault of the Items it would schedule.
                    const auto uid = interval_uid(interval);
                    if (uid != 0 && !own(uid))
                        return invalid_runtime;
                    definition.birth_faulty |= uid == 0 || interval_period(interval) > safe_integer;
                    definition.timer_faulty |= interval_period(interval) < 100;
                    definition.intervals.push_back(
                        {uid, interval_period(interval), static_cast<std::uint32_t>(definition.intervals.size())}
                    );
                }
                std::ranges::sort(definition.intervals, {}, &IntervalDefinition::uid);
                definition.firing.resize(definition.intervals.size());
                for (std::uint32_t index = 0; index < definition.intervals.size(); ++index)
                    definition.firing[definition.intervals[index].authored] = index;
                const auto interactions = item.interactions.value_or(std::vector<config::Interaction>{});
                for (const auto &interaction : interactions)
                    for (const auto &branch : {interaction.dragged, interaction.receiver})
                        if (branch && !plan_weights(*branch))
                            return invalid_message;
                // A header without a UID or with a zero selector UID is a deferred fault and owns no UID.
                for (const auto &interaction : interactions)
                    if (interaction.uid != 0 && selector_admitted(interaction.selector) && !own(interaction.uid))
                        return invalid_runtime;
                for (const auto &condition : item.conditions) {
                    if (!own(condition.uid))
                        return invalid_runtime;
                    std::vector<Uid> groups;
                    group_uids(condition.root, groups);
                    for (const auto uid : groups)
                        if (!own(uid))
                            return invalid_runtime;
                    if (!rules_admitted(condition.root))
                        return invalid_runtime;
                }
            }
            return {};
        }

        // Group memberships and Board spawns resolve to slots; Conditions lower
        // once every definition is indexed.
        void link() {
            for (auto &definition : config.items_) {
                definition.defaults_valid =
                    std::ranges::all_of(definition.counters, [&](const auto &counter) {
                        return find(config.counters_index_, counter.uid) != absent_slot;
                    }) &&
                    std::ranges::all_of(definition.intervals, [](const auto &interval) {
                        return interval.uid != 0 && interval.period_ms >= 100 && interval.period_ms <= safe_integer;
                    });
                for (const auto uid : definition.source->groups.value_or(std::vector<Uid>{}))
                    if (const auto group = find(config.groups_index_, uid); group != absent_slot)
                        definition.groups.push_back(group);
                std::ranges::sort(definition.groups);
                const auto repeated = std::ranges::unique(definition.groups);
                definition.groups.erase(repeated.begin(), repeated.end());
            }
            for (std::uint32_t slot = 0; slot < config.items_.size(); ++slot)
                for (const auto &condition : config.items_[slot].source->conditions) {
                    declare(config.conditions_index_, condition.uid);
                    config.conditions_.push_back(lower_condition(condition, slot, config));
                }
            for (auto &space : config.spaces_) {
                std::array<std::uint64_t, 64> occupied{};
                space.initial_board_valid = true;
                for (auto &spawn : space.board) {
                    space.board_faulty |= spawn.item_uid == 0;
                    spawn.item = spawn.item_uid == 0 ? absent_slot : find(config.items_index_, spawn.item_uid);
                    if (spawn.item == absent_slot || !config.items_[spawn.item].defaults_valid ||
                        !space.enabled_cell(spawn.x, spawn.y)) {
                        space.initial_board_valid = false;
                        continue;
                    }
                    const auto bit = std::uint64_t{1} << spawn.x;
                    space.initial_board_valid &= (occupied[spawn.y] & bit) == 0;
                    occupied[spawn.y] |= bit;
                }
            }
        }
    };

    std::expected<std::unique_ptr<const Config>, Config::Refusal> Config::compile(config::CoreConfig source) {
        std::unique_ptr<Config> config(new Config(std::move(source)));
        Compilation compilation{*config, {}};
        if (const auto refusal = compilation.definitions())
            return std::unexpected{Refusal{*refusal}};
        compilation.link();
        return std::unique_ptr<const Config>(std::move(config));
    }
} // namespace serakki::inline next
