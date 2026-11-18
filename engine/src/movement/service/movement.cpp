#include "movement/service/movement.hpp"

#include "outcome/service/outcome_executor.hpp"

#include <algorithm>
#include <limits>
#include <stdexcept>
#include <type_traits>
#include <utility>

namespace serakki {
    namespace {
        template <typename T> const T &admitted(const Prepared<T> &value) {
            if (!value)
                throw Failure(FailureCode::runtime, value.error().message);
            return *value;
        }

        bool matches(const CatalogItem &item, const Selector &selector) {
            switch (selector.kind) {
            case SelectorKind::any:
                return true;
            case SelectorKind::item:
                return item.uid == selector.definition.uid;
            case SelectorKind::group:
                if (selector.definition.found())
                    return std::ranges::binary_search(item.indexed_groups,
                                                      selector.definition.slot);
                return std::ranges::any_of(item.groups, [&](const auto &group) {
                    return group.uid == selector.definition.uid;
                });
            }
            std::unreachable();
        }

        std::uint16_t cell_index(GridPoint point) noexcept {
            return static_cast<std::uint16_t>(point.y * 64 + point.x);
        }

        GridPoint point_at(std::uint16_t cell) noexcept {
            return {cell % 64U, cell / 64U};
        }

        OutcomeStatus held(Identity item) {
            return std::unexpected(
                OutcomeRefusal{HeldOutcome{item}, "The Item is held by an interaction."});
        }

        OutcomeStatus no_route() {
            return std::unexpected(OutcomeRefusal{MoveOutcome{MoveReason::no_route}, "no-route"});
        }

        InteractedActor actor(const WorldRead &before, ItemHandle item, const WorldRead &after) {
            InteractedActor result{before.item_id(item),
                                   before.revision(item),
                                   before.location(item),
                                   {}};
            if (const auto current = after.find_item(result.id))
                result.current = CurrentActor{result.id,
                                              after.item_definition(*current),
                                              after.revision(*current),
                                              after.location(*current)};
            return result;
        }
    } // namespace

    std::optional<Movement::SelectedContact>
    Movement::select(const WorldRead &subjects, ItemHandle source, ItemHandle target) const {
        const auto &dragged = catalog_.item_at(subjects.item_definition_slot(source));
        const auto &receiver = catalog_.item_at(subjects.item_definition_slot(target));
        return select(dragged, receiver);
    }

    std::optional<Movement::SelectedContact> Movement::select(const CatalogItem &dragged,
                                                              const CatalogItem &receiver) const {
        for (const auto &rule : admitted(dragged.interactions)) {
            const auto &header = admitted(rule.header);
            if (header.on == ContactOn::apply && matches(receiver, header.selector))
                return SelectedContact{&rule, header};
        }
        for (const auto &rule : admitted(receiver.interactions)) {
            const auto &header = admitted(rule.header);
            if (header.on == ContactOn::receive && matches(dragged, header.selector))
                return SelectedContact{&rule, header};
        }
        return {};
    }

    bool Movement::free(std::uint8_t x, std::uint8_t y, const CatalogSpace &geometry) const {
        return x < geometry.width && y < geometry.height &&
               (geometry.enabled_rows[y] & (UINT64_C(1) << x)) &&
               !(occupied_[y] & (UINT64_C(1) << x));
    }

    Movement::Neighbors Movement::neighbors(std::uint16_t cell,
                                            const CatalogSpace &geometry) const {
        Neighbors result;
        const auto x = static_cast<int>(cell % 64U);
        const auto y = static_cast<int>(cell / 64U);
        for (int dy = -1; dy <= 1; ++dy)
            for (int dx = -1; dx <= 1; ++dx) {
                if (!dx && !dy)
                    continue;
                const auto nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= geometry.width || ny >= geometry.height)
                    continue;
                if (!(geometry.enabled_rows[static_cast<std::size_t>(ny)] &
                      (UINT64_C(1) << static_cast<unsigned>(nx))))
                    continue;
                if (dx && dy &&
                    (!free(static_cast<std::uint8_t>(nx), static_cast<std::uint8_t>(y), geometry) ||
                     !free(static_cast<std::uint8_t>(x), static_cast<std::uint8_t>(ny), geometry)))
                    continue;
                result.cells[result.count++] = static_cast<std::uint16_t>(ny * 64 + nx);
            }
        return result;
    }

    std::optional<Movement::Step>
    Movement::route(const RouteRead &board, const std::optional<Selector> &target, Random &random) {
        const auto origin = board.origin();
        const auto source = board.source();
        const auto &geometry = board.geometry();
        if (!geometry.contains({origin.x, origin.y}))
            return {};
        if (epoch_ == std::numeric_limits<std::uint32_t>::max()) {
            for (auto &cell : cells_) {
                cell.seen = 0;
                cell.endpoint_epoch = 0;
            }
            epoch_ = 0;
        }
        ++epoch_;
        bool has_endpoint = false;
        const auto endpoint = [&](const RouteRead::Item &item,
                                  std::optional<GridPoint> known = {}) {
            if (board.held(item))
                return;
            const bool selected =
                target ? matches(*item.definition, *target)
                       : select(board.source_definition(), *item.definition).has_value();
            if (!selected)
                return;
            const auto location = known ? *known : board.position(item);
            if (!geometry.contains({location.x, location.y}) ||
                (location.x == origin.x && location.y == origin.y))
                return;
            auto &cell = cells_[cell_index({location.x, location.y})];
            cell.endpoint_epoch = epoch_;
            cell.endpoint = item.handle;
            has_endpoint = true;
        };
        if (board.indexed()) {
            const auto rows = board.occupied_rows();
            std::copy(rows.begin(), rows.end(), occupied_.begin());
            occupied_[static_cast<std::size_t>(origin.y)] &= ~(UINT64_C(1) << origin.x);
            if (!target) {
                struct Contact {
                    RouteRead::Item item;
                    std::uint64_t order = 0;
                    std::uint16_t cell = 0;
                };

                std::array<Contact, 8> contacts;
                std::size_t count = 0;
                const auto x = static_cast<int>(origin.x), y = static_cast<int>(origin.y);
                for (int dy = -1; dy <= 1; ++dy)
                    for (int dx = -1; dx <= 1; ++dx) {
                        if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= geometry.width ||
                            y + dy >= geometry.height)
                            continue;
                        if (const auto item = board.occupant(static_cast<std::uint8_t>(x + dx),
                                                             static_cast<std::uint8_t>(y + dy)))
                            contacts[count++] = {*item,
                                                 0,
                                                 cell_index({static_cast<std::uint64_t>(x + dx),
                                                             static_cast<std::uint64_t>(y + dy)})};
                    }
                auto found = std::span{contacts}.first(count);
                if (count > 1) {
                    for (auto &contact : found)
                        contact.order = board.order_key(contact.item);
                    std::ranges::sort(found, {}, &Contact::order);
                }
                for (const auto &contact : found)
                    endpoint(contact.item, point_at(contact.cell));
            } else
                for (auto item = board.first_item(); item; item = board.next_item(*item))
                    if (item->handle != source)
                        endpoint(*item);
        } else {
            // Provisional construction may contain equal/wide cells. Its actual
            // canonical rows remain authoritative until whole-scene admission.
            occupied_.fill(0);
            for (auto item = board.first_item(); item; item = board.next_item(*item)) {
                if (item->handle == source)
                    continue;
                const auto location = board.position(*item);
                if (location.x < 64 && location.y < 64)
                    occupied_[static_cast<std::size_t>(location.y)] |= UINT64_C(1) << location.x;
                const auto dx =
                    origin.x > location.x ? origin.x - location.x : location.x - origin.x;
                const auto dy =
                    origin.y > location.y ? origin.y - location.y : location.y - origin.y;
                if (target || (dx <= 1 && dy <= 1))
                    endpoint(*item, location);
            }
        }
        const auto start = cell_index({origin.x, origin.y});
        if (!target) {
            const auto adjacent = neighbors(start, geometry);
            std::array<Step, 8> choices;
            std::size_t count = 0;
            for (std::uint8_t index = 0; index < adjacent.count; ++index) {
                const auto cell = adjacent.cells[index];
                const auto point = point_at(cell);
                const bool contact = cells_[cell].endpoint_epoch == epoch_;
                if (!contact && !free(static_cast<std::uint8_t>(point.x),
                                      static_cast<std::uint8_t>(point.y),
                                      geometry))
                    continue;
                choices[count++] = {point,
                                    contact ? std::optional(cells_[cell].endpoint) : std::nullopt};
            }
            if (!count)
                return {};
            return choices[static_cast<std::size_t>(random.integer(0, count, true))];
        }
        if (!has_endpoint)
            return {};
        std::size_t head = 0, tail = 1;
        queue_[0] = {start, start};
        cells_[start].seen = epoch_;
        bool first_layer = true;
        while (head < tail) {
            const auto end = tail;
            std::optional<Step> selected;
            std::uint16_t target_cell = 0;
            while (head < end) {
                const auto current = queue_[head++];
                const auto adjacent = neighbors(current.cell, geometry);
                for (std::uint8_t index = 0; index < adjacent.count; ++index) {
                    const auto next = adjacent.cells[index];
                    if (cells_[next].seen == epoch_)
                        continue;
                    const auto first = current.cell == start ? next : current.first;
                    if (cells_[next].endpoint_epoch == epoch_) {
                        if (!selected || next < target_cell) {
                            target_cell = next;
                            selected = Step{point_at(first),
                                            first_layer ? std::optional(cells_[next].endpoint)
                                                        : std::nullopt};
                        }
                        continue;
                    }
                    const auto point = point_at(next);
                    if (!free(static_cast<std::uint8_t>(point.x),
                              static_cast<std::uint8_t>(point.y),
                              geometry))
                        continue;
                    cells_[next].seen = epoch_;
                    queue_[tail++] = {next, first};
                }
            }
            if (selected)
                return selected;
            first_layer = false;
        }
        return {};
    }

    OutcomeStatus Movement::interact(World &world, ReceiptArena &receipts,
                                     const WorldRead &population, const WorldRead &subjects,
                                     ItemHandle source, ItemHandle target,
                                     const SelectedContact &selected, Random &random,
                                     OutcomeExecutor &executor) {
        for (const auto participant : {source, target}) {
            const auto id = subjects.item_id(participant);
            const auto live = world.read().find_item(id);
            if (live ? world.read().hold(*live) : subjects.hold(participant))
                return held(id);
        }
        ReadFence context_fence(world.memory());
        const auto context = world.read(context_fence);
        const auto rule_owner = selected.header.on == ContactOn::apply ? source : target;
        const auto owner_definition = subjects.item_definition_slot(rule_owner);
        const auto owner_id = subjects.item_id(rule_owner);
        std::array<std::optional<SelectedPlan>, 2> plans;
        std::array<ItemHandle, 2> participants{};
        std::array<bool, 2> receivers{};
        std::size_t count = 0;
        const auto prepare = [&](bool receiver) -> OutcomeStatus {
            const auto program = receiver ? selected.rule->receiver : selected.rule->dragged;
            if (!program)
                return {};
            const auto subject = receiver ? target : source;
            const auto origin = subjects.location(subject);
            const FrameFacts facts{population,
                                   SelfReceipt{subjects, subject},
                                   subjects.item_id(subject),
                                   origin,
                                   context,
                                   {catalog_.item_at(owner_definition).uid, owner_definition}};
            const auto &available = admitted(catalog_.outcome(*program).available);
            if (available.uid) {
                const auto gate = conditions_.evaluate(available, facts, true);
                if (!gate.active)
                    return std::unexpected(
                        OutcomeRefusal{InteractionOutcome{selected.header.uid, receiver, 0, gate},
                                       "Selected interaction is unavailable."});
            }
            const OutcomeFrame frame{facts, subjects.location(target), subjects.item_id(target)};
            plans[count].emplace(planner_.prepare_admitted(*program, frame, random));
            participants[count] = subject;
            receivers[count++] = receiver;
            return {};
        };
        const bool receiver_first = selected.header.on == ContactOn::receive;
        if (auto status = prepare(receiver_first); !status)
            return status;
        if (auto status = prepare(!receiver_first); !status)
            return status;
        const auto mark = receipts.mark();
        UndoScope attempt(world.memory());
        try {
            if (const auto owner = world.read().find_item(owner_id))
                world.revise_item(*owner);
            for (std::size_t index = 0; index < count; ++index) {
                const auto subject = participants[index];
                const auto id = subjects.item_id(subject);
                const auto live = world.read().find_item(id);
                if (!live || world.read().item_definition_slot(*live) !=
                                 subjects.item_definition_slot(subject)) {
                    receipts.truncate(mark);
                    return std::unexpected(OutcomeRefusal{
                        InteractionOutcome{selected.header.uid, receivers[index], id, {}},
                        "Selected interaction is unavailable."});
                }
                const auto &plan = plans[index];
                if (!plan)
                    throw std::logic_error(
                        "An admitted interaction branch lost its prepared lease.");
                auto status = executor.apply(world, receipts, *plan, random);
                if (!status) {
                    receipts.truncate(mark);
                    return status;
                }
            }
            attempt.commit();
        } catch (...) {
            receipts.truncate(mark);
            throw;
        }
        return {};
    }

    OutcomeStatus Movement::move(World &world, ReceiptArena &receipts, const SelectedMove &movement,
                                 const WorldRead &population, Random &random,
                                 std::uint16_t &remaining_moves, OutcomeExecutor &executor) {
        const auto source = world.read().find_item(movement.owner);
        if (!source || world.read().item_definition_slot(*source) != movement.definition.slot)
            return {};
        if (world.read().hold(*source))
            return held(movement.owner);
        if (!remaining_moves)
            return {};
        --remaining_moves;
        ReadFence before(world.memory());
        const auto subjects = world.read(before);
        BoardLocation previous;
        std::optional<Step> step;
        {
            const auto board = subjects.route_read(*source);
            if (!board)
                return no_route();
            previous = board->origin();
            step = route(*board, movement.target, random);
        }
        if (!step)
            return no_route();
        const BoardLocation location{previous.space, step->cell.x, step->cell.y};
        if (!step->contact) {
            world.relocate_item(*source, location);
            receipts.append<MovementRecord>(
                MovementRecord{movement.owner, movement.definition.uid, previous, location});
            receipts.append<PlacementRecord>(PlacementRecord{movement.owner,
                                                             movement.owner,
                                                             movement.definition.uid,
                                                             previous,
                                                             location});
            return {};
        }
        const auto target = *step->contact;
        const auto selected = select(subjects, *source, target);
        if (!selected)
            return std::unexpected(
                OutcomeRefusal{MoveOutcome{MoveReason::no_interaction}, "no-interaction"});
        const auto mark = receipts.mark();
        const auto moved = receipts.reserve();
        const auto contacted = receipts.reserve();
        auto status = interact(world,
                               receipts,
                               population,
                               subjects,
                               *source,
                               target,
                               *selected,
                               random,
                               executor);
        if (!status) {
            receipts.truncate(mark);
            return status;
        }
        receipts.fill<MovementRecord>(
            moved,
            MovementRecord{movement.owner, movement.definition.uid, previous, location});
        receipts.fill<InteractionRecord>(
            contacted,
            InteractionRecord{previous.space,
                              movement.owner,
                              subjects.item_id(target),
                              movement.definition.uid,
                              subjects.item_definition(target),
                              selected->header.uid,
                              selected->header.on == ContactOn::receive,
                              true,
                              subjects.location(target)});
        return {};
    }

    ReceiveResult Movement::receive(World &world, ReceiptArena &receipts,
                                    const ReceiveCommand &command, const WorldRead &population,
                                    Random &random, OutcomeExecutor &executor) {
        if (command.source == command.target)
            throw Failure(FailureTag::same_item, "Interaction requires distinct Items.");
        ReadFence before(world.memory());
        const auto subjects = world.read(before);
        const auto participant = [&](Identity id) {
            const auto found = subjects.find_item(id);
            if (!found)
                throw Failure(FailureTag::item,
                              {{FailureField::item_id, id}},
                              "Interaction participant is missing.");
            return *found;
        };
        const auto source = participant(command.source);
        const auto target = participant(command.target);
        for (const auto pair : {std::pair{source, command.source_revision},
                                std::pair{target, command.target_revision}})
            if (subjects.revision(pair.first) != pair.second)
                throw Failure(FailureTag::revision,
                              {{FailureField::entity_id, subjects.item_id(pair.first)}},
                              "Interaction participant revision is stale.");
        for (const auto item : {source, target})
            if (subjects.hold(item))
                throw outcome_error(held(subjects.item_id(item)).error());
        const auto selected = select(subjects, source, target);
        if (!selected)
            throw Failure(FailureTag::interaction_rule,
                          "No interaction rule matches the participants.");
        ReceiveResult result;
        result.source_before = receipts.capture(subjects.capture(source));
        result.target_before = receipts.capture(subjects.capture(target));
        const auto prefix = receipts.reserve();
        auto status = interact(world,
                               receipts,
                               population,
                               subjects,
                               source,
                               target,
                               *selected,
                               random,
                               executor);
        if (!status)
            throw outcome_error(status.error());
        result.event = {subjects.location(source).space,
                        command.source,
                        command.target,
                        subjects.item_definition(source),
                        subjects.item_definition(target),
                        selected->header.uid,
                        selected->header.on == ContactOn::receive,
                        false,
                        {}};
        receipts.fill<InteractionRecord>(prefix, result.event);
        if (const auto live = world.read().find_item(command.source))
            result.source_after = receipts.capture(world.read().capture(*live));
        if (const auto live = world.read().find_item(command.target))
            result.target_after = receipts.capture(world.read().capture(*live));
        return result;
    }

    template <typename Command>
    Movement::DropPlan Movement::classify_drop(const WorldRead &read,
                                               const Command &command) const {
        constexpr bool exact = std::is_same_v<Command, ExactDropCommand>;
        const auto rejected = [](DropRejectedReason reason) {
            return DropPlan{DropKind::reject, reason, {}, {}, {}};
        };
        const auto source = read.find_item(command.source.id);
        // A preview borrows only its own still-matching hold. The real command
        // releases that exact token first and classifies an ordinary unheld view.
        if (command.hold && (!source || read.hold(*source) != command.hold))
            return rejected(DropRejectedReason::stale_source);
        const bool same_location = command.source.location == command.target;
        if constexpr (exact)
            if (same_location)
                return {DropKind::ignored, {}, {}, {}, {}};
        if (!source)
            return rejected(DropRejectedReason::stale_source);
        if constexpr (exact) {
            if (read.revision(*source) != command.source.revision)
                return rejected(DropRejectedReason::stale_source);
        } else {
            if (read.item_definition(*source) != command.source.definition)
                return rejected(DropRejectedReason::stale_source);
        }
        if (read.hold(*source) && read.hold(*source) != command.hold)
            return rejected(DropRejectedReason::blocked);
        if (read.location(*source) != command.source.location)
            return rejected(DropRejectedReason::stale_source);
        if (same_location)
            return {DropKind::ignored, {}, *source, {}, {}};
        if (!command.occupant) {
            if (read.location(*source).space != command.target.space)
                return rejected(DropRejectedReason::invalid_target);
            const auto occupied =
                read.occupant(command.target.space, command.target.x, command.target.y);
            if (occupied && read.item_id(*occupied) != command.source.id)
                return rejected(DropRejectedReason::occupied);
            const auto room = read.find_room(command.target.space);
            if (!room)
                throw outcome_error(
                    {SpaceOutcome{command.target.space, 0}, "Space instance is missing."});
            if (!catalog_.space_at(read.room_active_definition(*room))
                     .contains({command.target.x, command.target.y}))
                return rejected(DropRejectedReason::invalid_target);
            return {DropKind::move, {}, *source, {}, {}};
        }
        const auto target = read.find_item(command.occupant->id);
        if (!target)
            return rejected(DropRejectedReason::stale_target);
        if constexpr (exact) {
            if (read.revision(*target) != command.occupant->revision)
                return rejected(DropRejectedReason::stale_target);
        } else {
            if (read.item_definition(*target) != command.occupant->definition)
                return rejected(DropRejectedReason::stale_target);
        }
        if (read.hold(*target))
            return rejected(DropRejectedReason::blocked);
        if (read.location(*target) != command.target)
            return rejected(DropRejectedReason::stale_target);
        if (read.location(*source).space != command.target.space)
            return rejected(DropRejectedReason::invalid_target);
        const auto contact = select(read, *source, *target);
        return {contact ? DropKind::interaction : DropKind::swap, {}, *source, *target, contact};
    }

    Movement::DropKind Movement::preview(const WorldRead &read, const DropCommand &command) const {
        return std::visit(
            [&](const auto &value) {
                return classify_drop(read, value).kind;
            },
            command);
    }

    template <typename Command>
    DropResult Movement::drop_command(World &world, ReceiptArena &receipts, const Command &command,
                                      const WorldRead &population, Random &random,
                                      OutcomeExecutor &executor) {
        constexpr bool exact = std::is_same_v<Command, ExactDropCommand>;
        static_assert(exact || std::is_same_v<Command, SemanticDropCommand>);
        const auto rejected = [&](DropRejectedReason reason) -> DropResult {
            return DropRejected{reason,
                                command.source.id,
                                command.occupant ? command.occupant->id : 0};
        };
        // Release belongs to this accepted command even when its action is rejected.
        // Authored contact effects instead share interact()'s nested atomic scope.
        if (command.hold && !world.release_hold(command.source.id, command.hold))
            return rejected(DropRejectedReason::stale_source);
        const auto mark = receipts.mark();
        try {
            ReadFence before(world.memory());
            const auto subjects = world.read(before);
            auto unheld = command;
            unheld.hold = 0;
            const auto plan = classify_drop(subjects, unheld);
            if (plan.kind == DropKind::reject)
                return rejected(plan.reason);
            if (plan.kind == DropKind::ignored)
                return DropIgnored{command.source.id, command.source.location};
            const auto source = plan.source;
            const auto target = plan.target;
            const auto source_location = subjects.location(source);
            if (plan.kind == DropKind::move) {
                world.relocate_item(source, command.target);
                receipts.append<PlacementRecord>(PlacementRecord{command.source.id,
                                                                 command.source.id,
                                                                 subjects.item_definition(source),
                                                                 source_location,
                                                                 command.target});
                return DropMoved{MovedActor{command.source.id,
                                            world.read().revision(source),
                                            source_location,
                                            command.target}};
            }
            const auto target_id = subjects.item_id(target);
            if (plan.kind == DropKind::swap) {
                const auto target_location = subjects.location(target);
                world.swap_items(source, target);
                receipts.append<SwapRecord>(SwapRecord{command.source.id,
                                                       target_id,
                                                       subjects.item_definition(source),
                                                       subjects.item_definition(target),
                                                       source_location,
                                                       target_location});
                return DropSwapped{
                    {command.source.id,
                     world.read().revision(source),
                     source_location,
                     target_location},
                    {target_id, world.read().revision(target), target_location, source_location}};
            }
            if (!plan.contact)
                throw std::logic_error("An interaction drop lost its selected contact.");
            const auto &selected = *plan.contact;
            const auto prefix = receipts.reserve();
            auto status = interact(world,
                                   receipts,
                                   population,
                                   subjects,
                                   source,
                                   target,
                                   selected,
                                   random,
                                   executor);
            if (!status) {
                receipts.truncate(mark);
                return rejected(DropRejectedReason::blocked);
            }
            receipts.fill<InteractionRecord>(
                prefix,
                InteractionRecord{source_location.space,
                                  command.source.id,
                                  target_id,
                                  subjects.item_definition(source),
                                  subjects.item_definition(target),
                                  selected.header.uid,
                                  selected.header.on == ContactOn::receive,
                                  false,
                                  {}});
            return DropInteracted{
                selected.header.uid,
                selected.header.on,
                actor(subjects, source, world.read()),
                {actor(subjects, target, world.read()), subjects.item_definition(target)}};
        } catch (const Failure &error) {
            receipts.truncate(mark);
            if (error.tag() == FailureTag::same_item)
                return rejected(DropRejectedReason::blocked);
            if (error.tag() == FailureTag::interaction_rule)
                return rejected(DropRejectedReason::invalid_target);
            if (error.tag() == FailureTag::item) {
                const auto target = command.occupant ? command.occupant->id : 0;
                const auto missing = error.item_id().value_or(0);
                return rejected(missing == target ? DropRejectedReason::stale_target
                                                  : DropRejectedReason::stale_source);
            }
            throw;
        }
    }

    DropResult Movement::drop(World &world, ReceiptArena &receipts, const DropCommand &command,
                              const WorldRead &population, Random &random,
                              OutcomeExecutor &executor) {
        return std::visit(
            [&](const auto &value) {
                return drop_command(world, receipts, value, population, random, executor);
            },
            command);
    }
} // namespace serakki
