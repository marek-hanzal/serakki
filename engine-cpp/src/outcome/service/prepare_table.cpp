#include "outcome/service/prepare_table.hpp"

#include "condition/service/evaluate_runtime_condition.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/service/read_prepared.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <tuple>
#include <type_traits>

namespace serakki {
namespace {

struct Preparation {
    const RuntimeState &facts;
    const TableContext &context;
    const GameConfig &config;
    ConditionEvaluator &conditions;
    SeededRandom &random;
    const std::shared_ptr<RuntimeMemory> &memory;
    EngineProfile *profile;
    std::uint64_t tick;
};

std::uint32_t index_of(std::size_t value) {
    if (value > std::numeric_limits<std::uint32_t>::max())
        throw EngineError{ErrorCode::invalid_runtime, "Prepared Outcome capacity exhausted."};
    return static_cast<std::uint32_t>(value);
}

void require_self(const TableContext &context) {
    if (!context.subject.id.present())
        throw EngineError::domain(DomainTag::outcome_context_missing, {{"reason", "missing-self"}},
                                  "Outcome Self context is missing.");
}

bool gate(const std::expected<Symbol, ProgramDiagnostic> &available,
          const Preparation &preparation) {
    const auto uid = read_prepared(available, preparation.config);
    if (!uid.present())
        return true;
    const auto &context = preparation.context;
    return evaluate_runtime_condition(preparation.conditions, uid,
                                      {preparation.facts, context.definitions_uid,
                                       context.subject_state, &context.subject, context.subject.id,
                                       context.context_state, context.origin},
                                      preparation.config)
        .active;
}

const OutcomeBlock *select_block(const OutcomeProgram &program, const Preparation &preparation) {
    const auto form = read_prepared(program.form, preparation.config);
    const auto blocks =
        program.block_range(read_prepared(program.alternatives, preparation.config));
    if (form != OutcomeForm::roll_set)
        return blocks.empty() ? nullptr : &blocks.front();
    std::pmr::vector<const OutcomeBlock *> eligible{preparation.memory.get()};
    for (const auto &block : blocks) {
        if (gate(block.available, preparation))
            eligible.push_back(&block);
    }
    if (eligible.size() <= 1)
        return eligible.empty() ? nullptr : eligible.front();
    double total = 0;
    for (const auto *block : eligible)
        total += read_prepared(block->weight, preparation.config);
    if (!std::isfinite(total))
        throw EngineError{ErrorCode::invalid_runtime, "Total weight is not finite."};
    const auto ticket = preparation.random.next_between(0, total);
    double maximum = 0;
    for (const auto *block : eligible) {
        maximum += read_prepared(block->weight, preparation.config);
        if (ticket < maximum)
            return block;
    }
    return eligible.back();
}

std::uint64_t quantity(QuantityBounds bounds, SeededRandom &random) {
    if (bounds.min == bounds.max)
        return bounds.min;
    const auto width = bounds.max - bounds.min + 1;
    const auto draw = std::floor(random.next_f64() * static_cast<double>(width));
    const auto offset = static_cast<std::uint64_t>(draw);
    return bounds.min + std::min(offset, width - 1);
}

std::optional<ResolvedDropDestination>
resolve_destination(const std::optional<DropDestination> &destination,
                    const Preparation &preparation) {
    if (!destination)
        return std::nullopt;
    return std::visit(
        [&](const auto &value) -> ResolvedDropDestination {
            using Destination = std::decay_t<decltype(value)>;
            if constexpr (std::is_same_v<Destination, DropPrevious>) {
                return ResolvedDropPrevious{preparation.facts.previous_space};
            } else if constexpr (std::is_same_v<Destination, DropParent>) {
                return ResolvedDropParent{preparation.context.origin.space};
            } else if constexpr (std::is_same_v<Destination, DropSpace>) {
                return ResolvedDropSpace{value.space_uid};
            } else if constexpr (std::is_same_v<Destination, DropInventory>) {
                const bool self = value.owner == DropInventoryOwner::self;
                const auto &context = preparation.context;
                if (self)
                    require_self(context);
                else if (!context.interaction_target_id.present())
                    throw EngineError::domain(DomainTag::outcome_context_missing,
                                              {{"reason", "missing-interaction-target"}},
                                              "Interaction target context is missing.");
                return ResolvedDropInventory{
                    self ? context.subject.id : context.interaction_target_id,
                    read_prepared(value.space_uid, preparation.config), self};
            } else {
                static_assert(std::is_same_v<Destination, void>, "Unhandled Drop destination");
            }
        },
        *destination);
}

ResolvedOrder resolve_order(const OrderOutcome &outcome, PreparedTable &table,
                            const Preparation &preparation) {
    const auto uid = read_prepared(outcome.production_uid, preparation.config);
    const auto &target = read_prepared(outcome.target, preparation.config);
    const auto &context = preparation.context;
    ResolvedOrder resolved{
        {}, uid, &preparation.facts, &preparation.facts, {index_of(table.candidates.size()), 0}};
    Symbol item_uid;
    std::pmr::vector<std::size_t> ordinals{preparation.memory.get()};
    if (std::holds_alternative<OrderSelf>(target)) {
        require_self(context);
        resolved.self_item_id = context.subject.id;
        resolved.subject_state = &context.subject_state;
        resolved.condition_context_state = &context.context_state;
        item_uid = context.subject.item_uid;
        table.candidates.push_back(context.subject);
    } else {
        const auto &query = std::get<OrderQuery>(target);
        item_uid = query.item_uid;
        ProfileScope profile{preparation.profile, ProfileOperation::query, preparation.tick};
        for (std::size_t ordinal = 0; ordinal < preparation.facts.item_count(); ++ordinal) {
            const auto &item = preparation.facts.item(ordinal);
            if (item.item_uid == item_uid &&
                matches_distance(query.distance, context.origin.space, context.origin.position,
                                 item.space, item.position()))
                ordinals.push_back(ordinal);
        }
        profile.work_units(preparation.facts.item_count());
    }
    const auto *definition = preparation.config.item(item_uid);
    if (!definition || !definition->production || !definition->production->line(uid))
        throw EngineError::domain(DomainTag::order_reference,
                                  {{"itemUid", preparation.config.symbols().text(item_uid)},
                                   {"productionUid", preparation.config.symbols().text(uid)}},
                                  "The selected Item has no referenced Production.");
    const auto rank = [&](const RuntimeItem &item) {
        const auto origin = context.origin.position;
        const auto dx = origin.x > item.x ? origin.x - item.x : item.x - origin.x;
        const auto dy = origin.y > item.y ? origin.y - item.y : item.y - origin.y;
        return std::tuple{std::max(dx, dy), item.y, item.x};
    };
    std::ranges::sort(ordinals, [&](std::size_t left, std::size_t right) {
        const auto &a = preparation.facts.item(left);
        const auto &b = preparation.facts.item(right);
        if (rank(a) != rank(b))
            return rank(a) < rank(b);
        const auto identity = a.id.compare(b.id);
        // Rust's stable sort preserves occurrence order even in invalid candidates
        // containing duplicate IDs. An ordinal tie keeps that without heap sorting.
        return identity == 0 ? left < right : identity < 0;
    });
    for (const auto ordinal : ordinals)
        table.candidates.push_back(preparation.facts.item(ordinal));
    resolved.candidates.count = index_of(table.candidates.size() - resolved.candidates.begin);
    return resolved;
}

std::optional<ResolvedOutcome> resolve_leaf(const OutcomeValue &outcome, PreparedTable &table,
                                            const Preparation &preparation) {
    const auto &context = preparation.context;
    const auto &config = preparation.config;
    return std::visit(
        [&](const auto &value) -> std::optional<ResolvedOutcome> {
            using Outcome = std::decay_t<decltype(value)>;
            if constexpr (std::is_same_v<Outcome, CounterOutcome>) {
                require_self(context);
                const auto uid = read_prepared(value.counter_uid, config);
                if (!config.has_counter(uid))
                    throw EngineError::domain(DomainTag::counter_missing,
                                              {{"itemId", context.subject.id.text()},
                                               {"counterUid", config.symbols().text(uid)},
                                               {"reason", "missing-counter"}},
                                              "Counter is missing from the project catalog.");
                return ResolvedCounter{context.subject.id, context.subject.item_uid, uid,
                                       read_prepared(value.delta, config)};
            } else if constexpr (std::is_same_v<Outcome, CounterTransferOutcome>) {
                const auto uid = read_prepared(value.counter_uid, config);
                if (!config.has_counter(uid))
                    throw EngineError::domain(
                        DomainTag::counter_missing,
                        {{"counterUid", config.symbols().text(uid)}, {"reason", "missing-counter"}},
                        "Transferred Counter is missing from the project catalog.");
                return ResolvedCounterTransfer{context.subject.id, uid};
            } else if constexpr (std::is_same_v<Outcome, TimeOutcome>) {
                return ResolvedTime{read_prepared(value.time, config)};
            } else if constexpr (std::is_same_v<Outcome, AtmosphereOutcome>) {
                const auto uid = read_prepared(value.atmosphere_uid, config);
                return ResolvedAtmosphere{context.origin.space, uid,
                                          read_prepared(value.duration, config)};
            } else if constexpr (std::is_same_v<Outcome, PlaylistOutcome>) {
                return ResolvedPlaylist{read_prepared(value.playlist_uid, config)};
            } else if constexpr (std::is_same_v<Outcome, RemoveOutcome>) {
                return ResolvedRemove{context.subject.id};
            } else if constexpr (std::is_same_v<Outcome, ReplaceOutcome>) {
                return ResolvedReplace{context.subject.id, read_prepared(value.item_uid, config)};
            } else if constexpr (std::is_same_v<Outcome, MoveOutcome>) {
                if (context.interaction_target_id.present())
                    throw EngineError{ErrorCode::invalid_runtime,
                                      "Move is unavailable in Apply/Receive branches."};
                require_self(context);
                return ResolvedMove{context.subject.id, context.subject.item_uid,
                                    read_prepared(value.target, config)};
            } else if constexpr (std::is_same_v<Outcome, OrderOutcome>) {
                return resolve_order(value, table, preparation);
            } else if constexpr (std::is_same_v<Outcome, ItemOutcome>) {
                const auto placement = read_prepared(value.placement, config);
                const auto destination =
                    resolve_destination(read_prepared(value.destination, config), preparation);
                const auto &subject = read_prepared(value.subject, config);
                if (std::holds_alternative<DropSelf>(subject)) {
                    require_self(context);
                    return ResolvedSelfDrop{context.subject.id, placement, destination};
                }
                const auto &drop = std::get<DropItem>(subject);
                const auto target = read_prepared(drop.target, config);
                const auto uid = read_prepared(drop.item_uid, config);
                const auto count =
                    quantity(read_prepared(drop.quantity, config), preparation.random);
                return ResolvedItemDrop{uid, count, placement, destination, target};
            } else if constexpr (std::is_same_v<Outcome, SpaceOutcome>) {
                const auto &space = read_prepared(value.space, config);
                if (std::holds_alternative<PreviousSpace>(space)) {
                    if (!preparation.facts.previous_space.present())
                        return std::nullopt;
                    return ResolvedSpaceOutcome{preparation.facts.previous_space, {}};
                }
                if (const auto *global = std::get_if<GlobalSpace>(&space))
                    return ResolvedSpaceOutcome{{}, global->space_uid};
                require_self(context);
                return ResolvedInventory{context.subject.id,
                                         std::get<InventorySpace>(space).space_uid};
            } else if constexpr (std::is_same_v<Outcome, SpaceResetOutcome>) {
                const auto target = read_prepared(value.target_space_uid, config);
                const auto uid = read_prepared(value.space_uid, config);
                return ResolvedSpaceReset{target.present() ? IdentityText{} : context.origin.space,
                                          uid, target};
            } else if constexpr (std::is_same_v<Outcome, InvalidOutcome>) {
                throw EngineError{ErrorCode::invalid_runtime,
                                  std::string(config.symbols().text(value.diagnostic.message))};
            } else {
                static_assert(std::is_same_v<Outcome, void>, "Unhandled resolved Outcome");
            }
        },
        outcome);
}

void resolve_group(std::span<const OutcomeLeaf> leaves, PreparedTable &table,
                   const Preparation &preparation) {
    for (const auto &leaf : leaves) {
        if (std::holds_alternative<RemoveOutcome>(leaf.value) ||
            std::holds_alternative<ReplaceOutcome>(leaf.value) ||
            std::holds_alternative<CounterTransferOutcome>(leaf.value))
            require_self(preparation.context);
        if (!gate(leaf.available, preparation))
            continue;
        auto resolved = resolve_leaf(leaf.value, table, preparation);
        if (resolved)
            table.outcomes.push_back(std::move(*resolved));
    }
}

} // namespace

PreparedTable prepare_table(const RuntimeState &facts, const TableContext &context,
                            const OutcomeProgram &program, const GameConfig &config,
                            ConditionEvaluator &conditions, SeededRandom &random,
                            const std::shared_ptr<RuntimeMemory> &memory, EngineProfile *profile,
                            std::uint64_t tick) {
    if (!memory)
        throw std::invalid_argument("Outcome preparation requires a memory owner");
    ProfileScope scope{profile, ProfileOperation::outcome, tick};
    PreparedTable table{facts, context, memory};
    const Preparation preparation{facts,  context, config,  conditions,
                                  random, memory,  profile, tick};
    const auto *selected = select_block(program, preparation);
    if (!selected)
        return table;
    const auto form = read_prepared(selected->form, config);
    const auto entries = read_prepared(selected->entries, config);
    if (form == OutcomeForm::sequence) {
        resolve_group(program.outcome_range(entries), table, preparation);
    } else if (form == OutcomeForm::roll) {
        for (const auto &roll : program.roll_range(entries)) {
            const auto chance = read_prepared(roll.chance, config);
            if (chance == 1 || random.next_f64() < chance)
                resolve_group(program.outcome_range(read_prepared(roll.outcomes, config)), table,
                              preparation);
        }
    } else {
        throw EngineError{ErrorCode::invalid_runtime, "Selected Outcome group is invalid."};
    }
    scope.work_units(table.outcomes.size());
    return table;
}

std::span<const RuntimeItem> PreparedTable::order_candidates(OrderCandidateRange range) const {
    const auto begin = static_cast<std::size_t>(range.begin);
    const auto count = static_cast<std::size_t>(range.count);
    if (begin > candidates.size() || count > candidates.size() - begin)
        throw std::logic_error("Captured Order range exceeds its prepared table");
    return std::span<const RuntimeItem>{candidates}.subspan(begin, count);
}

} // namespace serakki
