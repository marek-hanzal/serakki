#include "outcome/service/outcome_executor.hpp"

#include "movement/service/movement.hpp"
#include "production/service/production.hpp"
#include "receipt/service/retirement.hpp"

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <stdexcept>
#include <tuple>
#include <type_traits>

namespace serakki {
    namespace {
        OutcomeRefusal held(Identity id) {
            return {HeldOutcome{id}, "The Item is held by an interaction."};
        }

        OutcomeRefusal missing_space(Identity instance, DefinitionId definition,
                                     const char *message) {
            return {SpaceOutcome{instance, definition}, message};
        }

        OutcomeRefusal destination_block(DestinationReason reason, const char *message) {
            return {DestinationOutcome{reason}, message};
        }

        DefinitionId view_definition(const WorldRead &read) {
            const auto room = read.find_room(read.current_space());
            return room ? read.catalog().space_at(read.room_active_definition(*room)).uid : 0;
        }

        struct InitializedRoom {
            Identity instance = 0;
            std::optional<ResetRecord> receipt;
        };

        std::expected<InitializedRoom, OutcomeRefusal>
        initialize(World &world, CatalogReference definition, Identity owner) {
            if (!definition.found())
                return std::unexpected(
                    missing_space(0, definition.uid, "Space definition is missing."));
            const auto read = world.read();
            const auto item = owner ? read.find_item(owner) : std::optional<ItemHandle>{};
            if (owner && !item)
                return InitializedRoom{};
            const auto existing = read.find_address(owner, definition.uid);
            if (!existing && item && read.hold(*item))
                return std::unexpected(held(owner));
            const auto instance = world.initialize_space(definition.slot, owner);
            return InitializedRoom{instance,
                                   existing ? std::optional<ResetRecord>{}
                                            : ResetRecord{instance, definition.uid, true}};
        }

        bool contains_owner(const WorldRead &read, Identity owner, Identity destination) {
            auto room = read.find_room(destination);
            std::size_t depth = 0;
            while (room && read.room_owner(*room)) {
                if (++depth > read.room_count())
                    throw std::logic_error("Closed containment contains a cycle.");
                const auto id = read.room_owner(*room);
                if (id == owner)
                    return true;
                const auto parent = read.find_item(id);
                if (!parent)
                    throw std::logic_error("Closed containment lost its exact owner.");
                room = read.find_room(read.location(*parent).space);
            }
            return false;
        }

        auto placement_rank(GridPoint point, BoardLocation anchor) noexcept {
            // Authored anchors are safe53 values; JS Number addition can round ties.
            // Integer Manhattan arithmetic would change the selected cell at that edge.
            const auto dx = std::abs(static_cast<double>(point.x) - static_cast<double>(anchor.x));
            const auto dy = std::abs(static_cast<double>(point.y) - static_cast<double>(anchor.y));
            return std::tuple{dx + dy, point.y, point.x};
        }
    } // namespace

    OutcomeExecutor::OutcomeExecutor(const Catalog &catalog, OutcomePlanner &planner,
                                     Production &production, Movement &movement)
        : catalog_(catalog), planner_(planner), production_(production), movement_(movement) {
    }

    OutcomeStatus OutcomeExecutor::attempt(World &world, ReceiptArena &receipts,
                                           CatalogSlot program, const OutcomeFrame &frame,
                                           Random &random) {
        auto selected = planner_.prepare(program, frame, random);
        if (const auto pure = selected.counter_packet())
            return packet(world, receipts, selected, *pure);
        if (selected.effects().empty())
            return {};
        const auto mark = receipts.mark();
        UndoScope attempt(world.memory());
        try {
            auto result = apply(world, receipts, selected, random);
            if (result)
                attempt.commit();
            else
                receipts.truncate(mark);
            return result;
        } catch (...) {
            receipts.truncate(mark);
            throw;
        }
    }

    OutcomeStatus OutcomeExecutor::counter(World &world, ReceiptArena &receipts,
                                           const SelectedCounter &change) {
        const auto current = world.read();
        const auto live = current.find_item(change.owner);
        if (!live || *live != change.handle ||
            current.item_definition_slot(*live) != change.definition.slot)
            return {};
        if (current.hold(change.handle))
            return std::unexpected(held(change.owner));
        const auto previous = current.counter(change.handle, change.change.counter.slot);
        if (!previous)
            return {};
        if (world.change_counter(change.handle, change.change.counter.slot, change.change.delta)) {
            auto state = *previous;
            state.value = state.bounds.apply(state.value, change.change.delta);
            receipts.append<CounterRecord>(change.owner,
                                           change.definition.uid,
                                           change.change.counter.uid,
                                           *previous,
                                           state);
        }
        return {};
    }

    OutcomeStatus OutcomeExecutor::packet(World &world, ReceiptArena &receipts,
                                          const SelectedPlan &plan, CounterPacket changes) {
        const auto current = world.read();
        const auto live = current.find_item(changes.owner);
        if (!current.find_room(plan.origin().space) ||
            !current.find_room(plan.placement_origin().space) || !live || *live != changes.handle ||
            current.item_definition_slot(*live) != changes.definition.slot)
            return {};
        if (current.hold(changes.handle))
            return std::unexpected(held(changes.owner));
        // Counter-only writes cannot change identity, hold, location or lifetime.
        // All operands were admitted before entering this read-free application path.
        for (const auto &change : changes.changes) {
            const auto previous = world.read().counter(changes.handle, change.counter.slot);
            if (!previous)
                continue;
            if (world.change_counter(changes.handle, change.counter.slot, change.delta)) {
                auto state = *previous;
                state.value = state.bounds.apply(state.value, change.delta);
                receipts.append<CounterRecord>(changes.owner,
                                               changes.definition.uid,
                                               change.counter.uid,
                                               *previous,
                                               state);
            }
        }
        return {};
    }

    std::expected<OutcomeExecutor::DestinationPlacement, OutcomeRefusal>
    OutcomeExecutor::destination(World &world, const std::optional<SelectedDestination> &selected,
                                 const std::optional<ExplicitTarget> &target, BoardLocation origin,
                                 Placement placement) {
        DestinationPlacement result;
        CatalogReference definition;
        Identity owner = 0;
        if (target)
            definition = target->room;
        else if (!selected)
            return DestinationPlacement{origin, {}};
        else {
            switch (selected->kind) {
            case DestinationKind::parent: {
                const auto read = world.read();
                const auto room = read.find_room(selected->captured_space);
                const auto parent =
                    room ? read.find_item(read.room_owner(*room)) : std::optional<ItemHandle>{};
                if (!parent)
                    return std::unexpected(
                        destination_block(DestinationReason::missing_owner, "missing-owner"));
                return DestinationPlacement{read.location(*parent), {}};
            }
            case DestinationKind::previous:
                if (!selected->captured_space)
                    return std::unexpected(
                        destination_block(DestinationReason::missing_previous, "missing-previous"));
                result.origin.space = selected->captured_space;
                break;
            case DestinationKind::global:
                definition = selected->room;
                break;
            case DestinationKind::inventory:
                owner = selected->owner;
                definition = selected->room;
                if (!world.read().find_item(owner))
                    return std::unexpected(
                        destination_block(DestinationReason::missing_owner, "missing-owner"));
                break;
            }
        }
        if (definition.uid) {
            auto resolved = initialize(world, definition, owner);
            if (!resolved)
                return std::unexpected(resolved.error());
            if (!resolved->instance)
                return std::unexpected(
                    destination_block(DestinationReason::missing_owner, "missing-owner"));
            result.origin.space = resolved->instance;
            result.initialized = resolved->receipt;
        }
        if (placement == Placement::random) {
            result.origin.x = origin.x;
            result.origin.y = origin.y;
        } else if (target) {
            result.origin.x = target->cell.x;
            result.origin.y = target->cell.y;
        } else {
            const auto read = world.read();
            const auto room = read.find_room(result.origin.space);
            if (!room)
                return std::unexpected(
                    missing_space(result.origin.space, 0, "Space has no active Board geometry."));
            const auto &geometry = catalog_.space_at(read.room_active_definition(*room));
            result.origin.x = geometry.width / 2;
            result.origin.y = geometry.height / 2;
        }
        return result;
    }

    std::expected<std::span<const GridPoint>, OutcomeRefusal>
    OutcomeExecutor::positions(const WorldRead &read, BoardLocation origin, std::uint64_t quantity,
                               Placement placement, Identity except, Random &random) {
        const auto room = read.find_room(origin.space);
        if (!room)
            return std::unexpected(
                missing_space(origin.space, 0, "Space has no active Board geometry."));
        const auto &geometry = catalog_.space_at(read.room_active_definition(*room));
        auto &scratch = placement_;
        scratch.board.clear();
        scratch.free.clear();
        scratch.selected.clear();
        const auto area = static_cast<std::size_t>(geometry.width) * geometry.height;
        scratch.free.reserve(area);
        if (placement == Placement::random)
            scratch.board.reserve(area);
        std::array<std::uint64_t, 64> provisional{};
        const bool indexed = read.board_indexed(*room);
        std::optional<BoardLocation> ignored;
        if (except)
            if (const auto item = read.find_item(except);
                item && read.location(*item).space == origin.space)
                ignored = read.location(*item);
        if (!indexed)
            for (auto item = read.first_item(*room); item.slot != no_slot;
                 item = read.next_local_item(item)) {
                if (read.item_id(item) == except)
                    continue;
                const auto point = read.location(item);
                if (point.x < geometry.width && point.y < geometry.height)
                    provisional[static_cast<std::size_t>(point.y)] |= UINT64_C(1) << point.x;
            }
        for (std::uint8_t y = 0; y < geometry.height; ++y) {
            auto occupied = indexed ? read.occupied_row(*room, y) : provisional[y];
            if (indexed && ignored && ignored->y == y)
                occupied &= ~(UINT64_C(1) << ignored->x);
            auto enabled = geometry.enabled_rows[y];
            while (enabled) {
                const auto x = static_cast<std::uint64_t>(std::countr_zero(enabled));
                enabled &= enabled - 1;
                const GridPoint point{x, y};
                if (placement == Placement::random)
                    scratch.board.push_back(point);
                if (!(occupied & (UINT64_C(1) << x)))
                    scratch.free.push_back(point);
            }
        }
        if (quantity > scratch.free.size())
            return std::unexpected(OutcomeRefusal{FullOutcome{}, "board:full"});
        const auto count = static_cast<std::size_t>(quantity);
        if (placement == Placement::nearest) {
            const auto less = [&](GridPoint left, GridPoint right) {
                return placement_rank(left, origin) < placement_rank(right, origin);
            };
            if (count == 1) {
                const auto nearest = std::ranges::min_element(scratch.free, less);
                std::iter_swap(scratch.free.begin(), nearest);
            } else
                std::partial_sort(scratch.free.begin(),
                                  scratch.free.begin() + static_cast<std::ptrdiff_t>(count),
                                  scratch.free.end(),
                                  less);
            scratch.free.resize(count);
            return std::span<const GridPoint>{scratch.free};
        }
        scratch.selected.reserve(count);
        for (std::size_t index = 0; index < count; ++index) {
            const auto draw =
                static_cast<std::size_t>(random.integer(0, scratch.board.size(), true));
            const auto anchor = scratch.board[draw];
            const BoardLocation point{origin.space, anchor.x, anchor.y};
            const auto nearest =
                std::ranges::min_element(scratch.free, [&](GridPoint left, GridPoint right) {
                    return placement_rank(left, point) < placement_rank(right, point);
                });
            scratch.selected.push_back(*nearest);
            // Rank is total for distinct cells; unordered removal cannot change any
            // later nearest choice, and avoids shifting every remaining free cell.
            *nearest = scratch.free.back();
            scratch.free.pop_back();
        }
        return std::span<const GridPoint>{scratch.selected};
    }

    OutcomeStatus OutcomeExecutor::spawn(World &world, ReceiptArena &receipts,
                                         const SelectedSpawn &selected, BoardLocation origin,
                                         Identity origin_item, Random &random) {
        if (selected.destination && selected.destination->kind == DestinationKind::inventory &&
            selected.destination->owner_is_self &&
            !world.read().find_item(selected.destination->owner))
            return {};
        if (!selected.quantity)
            throw Failure(FailureCode::runtime, "Drop quantity must be positive.");
        auto resolved =
            destination(world, selected.destination, selected.target, origin, selected.placement);
        if (!resolved)
            return std::unexpected(resolved.error());
        // Destination initialization and its actual ID prefix precede this lookup.
        if (!selected.item.found())
            throw Failure(FailureTag::item,
                          {{FailureField::item_uid, selected.item.uid}},
                          "Drop Item definition is missing.");
        auto chosen = positions(world.read(),
                                resolved->origin,
                                selected.quantity,
                                selected.placement,
                                0,
                                random);
        if (!chosen)
            return std::unexpected(chosen.error());
        for (const auto point : *chosen) {
            const auto item =
                world.create_item(selected.item.slot, resolved->origin.space, point.x, point.y);
            receipts.append<CreationRecord>(
                world.read().item_id(item),
                origin_item,
                selected.item.uid,
                BoardLocation{resolved->origin.space, point.x, point.y});
        }
        if (resolved->initialized)
            receipts.append<ResetRecord>(*resolved->initialized);
        return {};
    }

    OutcomeStatus OutcomeExecutor::self_drop(World &world, ReceiptArena &receipts,
                                             const SelectedSelfDrop &selected, BoardLocation origin,
                                             Random &random) {
        if (!world.read().find_item(selected.owner))
            return {};
        auto resolved = destination(world, selected.destination, {}, origin, selected.placement);
        if (!resolved)
            return std::unexpected(resolved.error());
        const auto read = world.read();
        const auto owner = read.find_item(selected.owner);
        if (!owner)
            throw std::logic_error("Destination initialization retired relocation Self.");
        if (read.hold(*owner))
            return std::unexpected(held(selected.owner));
        if (contains_owner(read, selected.owner, resolved->origin.space))
            return std::unexpected(
                destination_block(DestinationReason::self_inventory, "self-inventory"));
        auto chosen =
            positions(read, resolved->origin, 1, selected.placement, selected.owner, random);
        if (!chosen) {
            if (std::holds_alternative<FullOutcome>(chosen.error().reason))
                return std::unexpected(destination_block(DestinationReason::full, "full"));
            return std::unexpected(chosen.error());
        }
        const auto previous = read.location(*owner);
        const auto definition = read.item_definition(*owner);
        const auto point = chosen->front();
        const BoardLocation next{resolved->origin.space, point.x, point.y};
        if (previous == next)
            world.revise_item(*owner);
        else
            world.relocate_item(*owner, next);
        if (resolved->initialized)
            receipts.append<ResetRecord>(*resolved->initialized);
        receipts.append<PlacementRecord>(selected.owner,
                                         selected.owner,
                                         definition,
                                         previous,
                                         next);
        return {};
    }

    OutcomeStatus OutcomeExecutor::navigation(World &world, ReceiptArena &receipts,
                                              const SelectedNavigation &selected) {
        if (selected.kind == NavigationKind::captured_instance) {
            if (world.read().find_room(selected.space))
                world.navigate(selected.space);
            return {};
        }
        auto resolved = initialize(world,
                                   selected.room,
                                   selected.kind == NavigationKind::inventory ? selected.owner : 0);
        if (!resolved)
            return std::unexpected(resolved.error());
        if (resolved->instance)
            world.navigate(resolved->instance);
        if (resolved->receipt)
            receipts.append<ResetRecord>(*resolved->receipt);
        return {};
    }

    OutcomeStatus OutcomeExecutor::order(World &world, ReceiptArena &receipts,
                                         const SelectedOrder &selected, const SelectedPlan &plan) {
        if (selected.self && !world.read().find_item(selected.self))
            return {};
        const auto &reads = plan.frame().reads;
        const WorldRead *subject = &reads.population;
        const WorldRead *context = &reads.population;
        if (selected.subject == OrderSubject::captured_self) {
            if (!reads.self)
                throw std::logic_error("Captured Self Order lost its subject observation.");
            subject = &reads.self->world;
            context = &reads.context;
        }
        for (const auto &candidate : plan.candidates(selected.candidates)) {
            const auto current = world.read();
            const auto live = current.find_item(candidate.id);
            if (!live || *live != candidate.handle ||
                current.item_definition_slot(*live) != candidate.definition.slot)
                continue;
            const FrameFacts facts{reads.population,
                                   SelfReceipt{*subject, candidate.handle},
                                   candidate.id,
                                   candidate.origin,
                                   *context,
                                   candidate.definition};
            if (production_.start(world, receipts, candidate.handle, selected.recipe.slot, facts))
                return {};
        }
        return std::unexpected(OutcomeRefusal{OrderOutcome{selected.recipe.uid},
                                              "No captured Production candidate can start."});
    }

    OutcomeStatus OutcomeExecutor::apply(World &world, ReceiptArena &receipts,
                                         const SelectedPlan &plan, Random &random) {
        if (const auto pure = plan.counter_packet())
            return packet(world, receipts, plan, *pure);

        struct Replacement {
            std::uint32_t capture;
            Identity successor;
        };

        std::optional<Replacement> replacement;
        std::uint16_t moves = 128;
        for (const auto &effect : plan.effects()) {
            if (!world.read().find_room(plan.origin().space))
                break;
            if (!world.read().find_room(plan.placement_origin().space))
                continue;
            const auto status = std::visit(
                [&](const auto &selected) -> OutcomeStatus {
                    using Effect = std::remove_cvref_t<decltype(selected)>;
                    if constexpr (std::is_same_v<Effect, SelectedCounter>)
                        return counter(world, receipts, selected);
                    else if constexpr (std::is_same_v<Effect, SelectedTransfer>) {
                        if (!replacement)
                            return {};
                        const auto &source = receipts.capture(replacement->capture);
                        if (source.id != selected.owner || !source.counters)
                            return {};
                        const auto receipt = std::ranges::lower_bound(*source.counters,
                                                                      selected.counter.uid,
                                                                      {},
                                                                      &NamedCounter::uid);
                        if (receipt == source.counters->end() ||
                            receipt->uid != selected.counter.uid)
                            return {};
                        const auto owner = world.read().find_item(replacement->successor);
                        if (!owner)
                            return {};
                        if (world.read().hold(*owner))
                            return std::unexpected(held(replacement->successor));
                        world.transfer_counter(*owner, selected.counter.slot, receipt->state);
                    } else if constexpr (std::is_same_v<Effect, SelectedClock>)
                        world.assign_time(selected.time);
                    else if constexpr (std::is_same_v<Effect, SelectedPlaylist>)
                        world.assign_playlist(selected.playlist.uid);
                    else if constexpr (std::is_same_v<Effect, SelectedEnvironment>) {
                        if (world.read().find_room(selected.space))
                            world.select_atmosphere(selected.space,
                                                    selected.environment.uid,
                                                    selected.duration);
                    } else if constexpr (std::is_same_v<Effect, SelectedRetire>) {
                        const auto owner = world.read().find_item(selected.owner);
                        if (!owner)
                            return {};
                        const auto read = world.read();
                        if (read.hold(*owner))
                            return std::unexpected(held(selected.owner));
                        const auto location = read.location(*owner);
                        const auto definition = read.item_definition(*owner);
                        const auto destroyed = view_definition(read);
                        static_cast<void>(append_retired(receipts,
                                                         world.retire_item_tree(*owner),
                                                         selected.owner,
                                                         destroyed));
                        receipts.append<RetirementRecord>(selected.owner,
                                                          0,
                                                          definition,
                                                          location,
                                                          true);
                    } else if constexpr (std::is_same_v<Effect, SelectedReplace>) {
                        const auto owner = world.read().find_item(selected.owner);
                        if (!owner)
                            return {};
                        const auto destroyed = view_definition(world.read());
                        auto replaced = world.replace_item(*owner, selected.item);
                        if (!replaced) {
                            if (replaced.error() == ReplacementBlock::held)
                                return std::unexpected(held(selected.owner));
                            return std::unexpected(OutcomeRefusal{FullOutcome{}, "board:full"});
                        }
                        const auto read = world.read();
                        const auto successor = read.item_id(replaced->successor);
                        const auto capture = append_retired(receipts,
                                                            std::move(replaced->retired),
                                                            selected.owner,
                                                            destroyed);
                        if (!capture)
                            throw std::logic_error("Replacement lost its exact source capture.");
                        const auto &source = receipts.capture(*capture);
                        receipts.append<CreationRecord>(successor,
                                                        source.id,
                                                        read.item_definition(replaced->successor),
                                                        read.location(replaced->successor));
                        receipts.append<RetirementRecord>(source.id,
                                                          successor,
                                                          source.definition,
                                                          source.location,
                                                          true);
                        replacement = Replacement{*capture, successor};
                    } else if constexpr (std::is_same_v<Effect, SelectedOrder>)
                        return order(world, receipts, selected, plan);
                    else if constexpr (std::is_same_v<Effect, SelectedMove>)
                        return movement_.move(world,
                                              receipts,
                                              selected,
                                              plan.frame().reads.population,
                                              random,
                                              moves,
                                              *this);
                    else if constexpr (std::is_same_v<Effect, SelectedSpawn>)
                        return spawn(world,
                                     receipts,
                                     selected,
                                     plan.placement_origin(),
                                     plan.origin_item(),
                                     random);
                    else if constexpr (std::is_same_v<Effect, SelectedSelfDrop>)
                        return self_drop(world,
                                         receipts,
                                         selected,
                                         plan.placement_origin(),
                                         random);
                    else if constexpr (std::is_same_v<Effect, SelectedNavigation>)
                        return navigation(world, receipts, selected);
                    else if constexpr (std::is_same_v<Effect, SelectedReset>) {
                        const auto read = world.read();
                        const auto room = selected.target_room.uid
                                              ? read.find_address(0, selected.target_room.uid)
                                              : read.find_room(selected.space);
                        if (!room)
                            return std::unexpected(missing_space(selected.space,
                                                                 selected.target_room.uid,
                                                                 "Reset target Space is missing."));
                        if (!selected.room.found())
                            return std::unexpected(missing_space(0,
                                                                 selected.room.uid,
                                                                 "Space definition is missing."));
                        auto reset = world.reset_space(read.room_id(*room), selected.room.slot);
                        static_cast<void>(append_retired(receipts,
                                                         std::move(reset.retired),
                                                         0,
                                                         reset.evacuated_definition));
                        receipts.append<ResetRecord>(reset.space, selected.room.uid);
                    } else
                        static_assert(std::is_same_v<Effect, void>);
                    return {};
                },
                effect);
            if (!status)
                return status;
        }
        return {};
    }
} // namespace serakki
