#include "config/service/config.hpp"

#include "numeric/constant/safe_integer.hpp"

#include <algorithm>
#include <boost/unordered/unordered_flat_set.hpp>

namespace serakki::inline next {
    namespace {
        // Refusal codes of configuration admission (`EngineErrorCode`).
        constexpr std::uint32_t invalid_runtime = 0x00020001, invalid_message = 0x00010001;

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

        // Range bounds are counts; one beyond a safe integer is a refused configuration.
        bool counts_admitted(const config::ConditionNode &node) {
            return std::visit(
                [](const auto &entry) {
                    using Node = std::remove_cvref_t<decltype(entry)>;
                    if constexpr (std::is_same_v<Node, config::RangeRule>)
                        return entry.min.value_or(0) <= safe_integer && entry.max.value_or(0) <= safe_integer;
                    else if constexpr (std::is_same_v<Node, config::ConditionGroup>)
                        return std::ranges::all_of(entry.children, counts_admitted);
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

    // One cold pass in the reference order of admission: Items and their default
    // Counters, Spaces, Atmospheres, Counter and Group definitions, playlists, the
    // start, then each Item's Lines, intervals, interactions and Conditions. The
    // first fault decides the refusal code.
    struct Config::Compilation {
        Config &config;
        boost::unordered_flat_set<Uid> owned;

        bool own(Uid uid) {
            return uid != 0 && owned.insert(uid).second;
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
                    DefaultCounter row{counter.uid, absent_slot, value.value_or(CounterValue{}), {}};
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
                config.items_index_.emplace(key, static_cast<std::uint32_t>(config.items_.size()));
                config.items_.push_back(std::move(definition));
            }
            for (const auto &space : source.spaces) {
                SpaceDefinition definition;
                definition.uid = space.uid;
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
                AtmosphereDefinition definition{atmosphere.uid, {}};
                if (!own(atmosphere.uid))
                    return invalid_runtime;
                config.atmospheres_index_.emplace(atmosphere.uid, static_cast<std::uint32_t>(config.atmospheres_.size()));
                for (const auto &phase : atmosphere.lighting.phases) {
                    const auto time = GameTime::admit(phase.time);
                    if (!own(phase.uid) || !time)
                        return invalid_runtime;
                    definition.phases.push_back({phase.uid, *time});
                }
                config.atmospheres_.push_back(std::move(definition));
            }
            for (const auto &[rows, values, index] :
                 {std::tuple{&source.counters, &config.counters_, &config.counters_index_},
                  std::tuple{&source.groups, &config.groups_, &config.groups_index_}})
                for (const auto &row : *rows) {
                    if (!own(row.uid))
                        return invalid_runtime;
                    index->emplace(row.uid, static_cast<std::uint32_t>(values->size()));
                    values->push_back(row.uid);
                }
            if (source.music) {
                for (const auto &[uid, playlist] : source.music->playlists.entries) {
                    if (!own(uid))
                        return invalid_runtime;
                    config.playlists_index_.emplace(uid, static_cast<std::uint32_t>(config.playlists_.size()));
                    config.playlists_.push_back(uid);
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
                                return material.quantity <= safe_integer;
                            });
                        if (!references_admitted)
                            return invalid_runtime;
                        if (!plan_weights(line.outcome))
                            return invalid_message;
                        const auto recipe = static_cast<std::uint32_t>(config.recipes_.size());
                        definition.recipes.push_back(recipe);
                        config.recipes_index_.emplace(line.uid, recipe);
                        config.recipes_.push_back({line.uid, slot, &line});
                    }
                    for (const auto recipe : definition.recipes)
                        if (!own(config.recipes_[recipe].uid))
                            return invalid_runtime;
                }
                for (const auto &interval : item.interval.value_or(std::vector<config::Interval>{})) {
                    if (!plan_weights(interval))
                        return invalid_message;
                    // An interval without a UID is a deferred fault of the Items it would schedule.
                    const auto uid = interval_uid(interval);
                    if (uid != 0 && !own(uid))
                        return invalid_runtime;
                    definition.birth_faulty |= uid == 0 || interval_period(interval) > safe_integer;
                    definition.intervals.push_back({uid, interval_period(interval)});
                }
                std::ranges::sort(definition.intervals, {}, &IntervalDefinition::uid);
                for (const auto &interaction : item.interactions.value_or(std::vector<config::Interaction>{})) {
                    for (const auto &branch : {interaction.dragged, interaction.receiver})
                        if (branch && !plan_weights(*branch))
                            return invalid_message;
                    if (!own(interaction.uid))
                        return invalid_runtime;
                }
                for (const auto &condition : item.conditions) {
                    if (!own(condition.uid))
                        return invalid_runtime;
                    std::vector<Uid> groups;
                    group_uids(condition.root, groups);
                    for (const auto uid : groups)
                        if (!own(uid))
                            return invalid_runtime;
                    if (!counts_admitted(condition.root))
                        return invalid_runtime;
                    config.conditions_index_.emplace(condition.uid, static_cast<std::uint32_t>(config.conditions_.size()));
                    config.conditions_.push_back({condition.uid, slot, &condition});
                }
            }
            return {};
        }

        // References resolve to slots; the default proofs of Items and Boards follow.
        void link() {
            for (auto &definition : config.items_) {
                const auto &item = *definition.source;
                for (const auto uid : item.groups.value_or(std::vector<Uid>{}))
                    if (const auto group = find(config.groups_index_, uid); group != absent_slot)
                        definition.groups.push_back(group);
                std::ranges::sort(definition.groups);
                const auto repeated = std::ranges::unique(definition.groups);
                definition.groups.erase(repeated.begin(), repeated.end());
                for (auto &counter : definition.counters)
                    counter.counter = find(config.counters_index_, counter.uid);
                definition.defaults_valid =
                    std::ranges::all_of(definition.counters, [](const auto &counter) {
                        return counter.counter != absent_slot;
                    }) &&
                    std::ranges::all_of(definition.intervals, [](const auto &interval) {
                        return interval.uid != 0 && interval.period_ms >= 100 && interval.period_ms <= safe_integer;
                    });
            }
            for (auto &space : config.spaces_) {
                space.atmosphere = find(config.atmospheres_index_, space.atmosphere_uid);
                std::array<std::uint64_t, 64> occupied{};
                space.initial_board_valid = true;
                for (auto &spawn : space.board) {
                    space.board_faulty |= spawn.item_uid == 0;
                    spawn.item = spawn.item_uid == 0 ? absent_slot : find(config.items_index_, spawn.item_uid);
                    if (spawn.item_uid == 0 || spawn.item == absent_slot || !config.items_[spawn.item].defaults_valid)
                        space.initial_board_valid = false;
                    if (!space.enabled_cell(spawn.x, spawn.y)) {
                        space.initial_board_valid = false;
                        continue;
                    }
                    const auto bit = std::uint64_t{1} << spawn.x;
                    if (occupied[spawn.y] & bit)
                        space.initial_board_valid = false;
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

    std::uint32_t Config::find(const Index &index, Uid uid) noexcept {
        const auto found = index.find(uid);
        return found == index.end() ? absent_slot : found->second;
    }

    std::uint32_t Config::item(Uid uid) const noexcept {
        return find(items_index_, uid);
    }
    std::uint32_t Config::space(Uid uid) const noexcept {
        return find(spaces_index_, uid);
    }
    std::uint32_t Config::atmosphere(Uid uid) const noexcept {
        return find(atmospheres_index_, uid);
    }
    std::uint32_t Config::counter(Uid uid) const noexcept {
        return find(counters_index_, uid);
    }
    std::uint32_t Config::group(Uid uid) const noexcept {
        return find(groups_index_, uid);
    }
    std::uint32_t Config::playlist(Uid uid) const noexcept {
        return find(playlists_index_, uid);
    }
    std::uint32_t Config::recipe(Uid uid) const noexcept {
        return find(recipes_index_, uid);
    }
    std::uint32_t Config::condition(Uid uid) const noexcept {
        return find(conditions_index_, uid);
    }
} // namespace serakki::inline next
