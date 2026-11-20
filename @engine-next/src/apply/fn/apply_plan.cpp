// long-file: 401 lines; one owner: the effect loop and each effect's checks, writes and receipts, which share one plan order and one refusal policy.
#include "apply/fn/apply_plan.hpp"

#include "apply/fn/effects.hpp"
#include "apply/fn/place.hpp"
#include "apply/fn/retire.hpp"
#include "apply/fn/space.hpp"
#include "checkpoint/fn/world_image.hpp"

#include <algorithm>
#include <cmath>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        CounterState counter_state(const World::CounterCell &cell, CounterValue value) {
            CounterState state{value.number(), {}, {}};
            if (cell.bounds.has_minimum)
                state.min = CounterValue{cell.bounds.minimum}.number();
            if (cell.bounds.has_maximum)
                state.max = CounterValue{cell.bounds.maximum}.number();
            return state;
        }

        Location location_of(const WorldRead &read, std::uint32_t row) {
            const auto cell = read.item_cell(row);
            return {read.space(read.item_core(row).space).id, {cell.x, cell.y}};
        }

        // The latest replacement of this application: Self's removal capture and its successor.
        struct Replacement {
            StateItem source;
            Identity successor = 0;
        };

        class Application {
          public:
            Application(ApplyContext &context, const SelectedPlan &plan, const OutcomeFrame &frame)
                : context_(context), world_(context.world), plan_(plan), frame_(frame) {
            }

            Applied run() {
                if (plan_.packet)
                    return packet();
                for (const auto &effect : plan_.effects) {
                    const auto live = world_.read();
                    if (live.space_row(plan_.origin.space) == no_row)
                        return done();
                    if (live.space_row(frame_.anchor.space) == no_row)
                        continue;
                    auto result = std::visit([&](const auto &selected) { return apply(selected); }, effect);
                    if (!result || *result)
                        return result;
                }
                return done();
            }

          private:
            ApplyContext &context_;
            World &world_;
            const SelectedPlan &plan_;
            const OutcomeFrame &frame_;
            std::optional<Replacement> replacement_;
            std::uint32_t moves_ = 128;

            Uid current_definition() const {
                const auto read = world_.read();
                return read.space_definition(read.places().current);
            }

            // Writes a Counter change with its revision and receipt; an absent membership or an unchanged value writes nothing.
            void change(std::uint32_t row, const SelectedCounter &change) {
                const auto read = world_.read();
                for (std::uint32_t index = 0; index < read.counter_count(row); ++index) {
                    const auto cell = read.counter_at(row, index);
                    if (cell.uid != change.counter_uid)
                        continue;
                    const auto next = cell.bounds.apply(cell.value, change.delta);
                    if (next == cell.value)
                        return;
                    world_.revise_item(row, context_.issuer.issue());
                    world_.write_counter(row, index, next);
                    context_.receipts.append({CounterChanged{change.item, change.item_uid, change.counter_uid,
                                                             counter_state(cell, cell.value),
                                                             counter_state(cell, next)}});
                    return;
                }
            }

            Applied packet() {
                const auto live = world_.read();
                if (live.space_row(plan_.origin.space) == no_row || live.space_row(frame_.anchor.space) == no_row)
                    return done();
                const auto row = live.item_row(plan_.origin_item);
                if (row == no_row)
                    return done();
                if (live.item_hold(row) != 0)
                    return refused(refusal::held(plan_.origin_item));
                for (const auto &effect : plan_.effects)
                    change(row, std::get<SelectedCounter>(effect));
                return done();
            }

            Applied apply(const SelectedCounter &selected) {
                const auto read = world_.read();
                const auto row = read.item_row(selected.item);
                if (row == no_row)
                    return done();
                if (read.item_hold(row) != 0)
                    return refused(refusal::held(selected.item));
                change(row, selected);
                return done();
            }

            // Overwrites the successor's Counter with the replaced Item's, silently: no revision, no receipt.
            Applied apply(const SelectedTransfer &selected) {
                if (!replacement_ || replacement_->source.id != selected.item || !replacement_->source.counters)
                    return done();
                const auto &entries = replacement_->source.counters->entries;
                const auto found = std::ranges::lower_bound(entries, selected.counter_uid, {},
                                                            &std::pair<Uid, CounterState>::first);
                if (found == entries.end() || found->first != selected.counter_uid)
                    return done();
                const auto read = world_.read();
                const auto successor = read.item_row(replacement_->successor);
                if (successor == no_row)
                    return done();
                if (read.item_hold(successor) != 0)
                    return refused(refusal::held(replacement_->successor));
                const auto &state = found->second;
                World::CounterCell cell{selected.counter_uid, *CounterValue::admit(state.value), {}};
                if (state.min)
                    cell.bounds = {CounterValue::admit(*state.min)->units, cell.bounds.maximum, true, false};
                if (state.max) {
                    cell.bounds.maximum = CounterValue::admit(*state.max)->units;
                    cell.bounds.has_maximum = true;
                }
                if (const auto current = read.counter(successor, selected.counter_uid);
                    current && current->value == cell.value && current->bounds == cell.bounds)
                    return done();
                world_.put_counter(successor, cell);
                return done();
            }

            Applied apply(const SelectedTime &selected) {
                auto clock = world_.read().clock();
                clock.time = selected.time;
                world_.update_clock(clock);
                return done();
            }

            Applied apply(const SelectedPlaylist &selected) {
                auto clock = world_.read().clock();
                if (clock.playlist == selected.playlist_uid)
                    return done();
                clock.playlist = selected.playlist_uid;
                world_.update_clock(clock);
                if (world_.config().playlist(selected.playlist_uid) == absent_slot)
                    world_.request_admission();
                return done();
            }

            Applied apply(const SelectedAtmosphere &selected) {
                const auto read = world_.read();
                const auto &config = read.config();
                const auto room = read.space_row(selected.space);
                if (room == no_row)
                    return done();
                const auto failure = [&](const char *reason) {
                    FailureFields fields;
                    fields.space = selected.space;
                    fields.atmosphere_uid = selected.atmosphere_uid;
                    fields.reason = reason;
                    return std::unexpected{Failure{ReferencedFailure{atmosphere_transition, std::move(fields)}}};
                };
                if (config.atmosphere(selected.atmosphere_uid) == absent_slot)
                    return failure("missing-atmosphere");
                const auto override = read.atmosphere(room);
                const auto previous = override.atmosphere != 0
                                          ? override.atmosphere
                                          : config.spaces()[config.space(read.space(room).active)].atmosphere_uid;
                if (previous == 0)
                    return failure("missing-atmosphere");
                if (previous == selected.atmosphere_uid)
                    return done();
                const auto duration = selected.duration;
                if (!std::isfinite(duration) || duration < 0 || duration > 1440)
                    return std::unexpected{Failure{BareFailure{invalid_runtime}}};
                world_.set_atmosphere(room, duration == 0 ? World::AtmosphereCell{selected.atmosphere_uid}
                                                          : World::AtmosphereCell{selected.atmosphere_uid, previous,
                                                                                  duration, 0});
                if (duration != 0 && config.atmosphere(previous) == absent_slot)
                    world_.request_admission();
                auto clock = world_.read().clock();
                clock.has_atmospheres = true;
                world_.update_clock(clock);
                return done();
            }

            Applied apply(const SelectedRemove &selected) {
                const auto read = world_.read();
                const auto row = read.item_row(selected.item);
                if (row == no_row)
                    return done();
                if (read.item_hold(row) != 0)
                    return refused(refusal::held(selected.item));
                const auto location = location_of(read, row);
                const auto uid = read.config().items()[read.item_core(row).definition].uid;
                const auto destroyed = current_definition();
                Retired retired;
                retire_tree(world_, row, retired);
                append_retired(context_.receipts, retired, selected.item, destroyed);
                context_.receipts.append({ItemDisappeared{location.space, selected.item, uid, location}, 0, true});
                return done();
            }

            Applied apply(const SelectedReplace &selected) {
                const auto read = world_.read();
                const auto &config = read.config();
                const auto row = read.item_row(selected.item);
                if (row == no_row)
                    return done();
                const auto destroyed = current_definition();
                if (read.item_hold(row) != 0)
                    return refused(refusal::held(selected.item));
                const auto location = location_of(read, row);
                const auto uid = config.items()[read.item_core(row).definition].uid;
                const auto successor = context_.issuer.issue();
                const auto definition = config.item(selected.item_uid);
                if (definition == absent_slot) {
                    FailureFields fields;
                    fields.item_uid = selected.item_uid;
                    return std::unexpected{Failure{ReferencedFailure{item_not_found, std::move(fields)}}};
                }
                const auto revision = context_.issuer.issue();
                if (config.items()[definition].birth_faulty)
                    return std::unexpected{Failure{BareFailure{invalid_runtime}}};
                const auto space = read.item_core(row).space;
                const auto &geometry = config.spaces()[config.space(read.space(space).active)];
                if (!geometry.enabled_cell(location.position.x, location.position.y))
                    return refused(refusal::full());
                if (const auto occupant = read.occupant(space, location.position.x, location.position.y);
                    occupant != no_row && occupant != row)
                    return refused(refusal::full());
                Retired retired;
                retire_tree(world_, row, retired);
                if (!config.items()[definition].defaults_valid)
                    world_.request_admission();
                world_.birth(definition, space, static_cast<std::uint8_t>(location.position.x),
                             static_cast<std::uint8_t>(location.position.y), successor, revision);
                const auto root = append_retired(context_.receipts, retired, selected.item, destroyed);
                context_.receipts.append({ItemSpawned{successor, selected.item_uid, selected.item, location}});
                context_.receipts.append({ItemDisappeared{location.space, selected.item, uid, location}, successor, true});
                replacement_ = Replacement{std::get<ItemRemoved>(context_.receipts[root].event).snapshot, successor};
                return done();
            }

            Applied apply(const SelectedMove &selected) {
                return apply_move(context_, selected, frame_, moves_);
            }

            Applied apply(const SelectedOrder &selected) {
                return apply_order(context_, selected, frame_);
            }

            Applied apply(const SelectedSpawn &selected) {
                const auto &config = world_.config();
                const auto &destination = selected.destination;
                if (destination.kind == Destination::Kind::inventory && destination.self_owner &&
                    world_.read().item_row(destination.owner) == no_row)
                    return done();
                const auto placement =
                    resolve_destination(context_, destination, selected.target, frame_.anchor, selected.placement);
                if (!placement)
                    return std::unexpected{placement.error()};
                if (placement->refusal)
                    return refused(*placement->refusal);
                const auto definition = config.item(selected.item_uid);
                if (definition == absent_slot) {
                    FailureFields fields;
                    fields.item_uid = selected.item_uid;
                    return std::unexpected{Failure{ReferencedFailure{item_not_found, std::move(fields)}}};
                }
                std::vector<Position> cells;
                if (auto refusal = choose_cells(context_, placement->anchor, selected.quantity, selected.placement, no_row,
                                                cells))
                    return refused(std::move(*refusal));
                const auto space = world_.read().space_row(placement->anchor.space);
                for (const auto &cell : cells) {
                    const auto id = context_.issuer.issue();
                    const auto revision = context_.issuer.issue();
                    if (config.items()[definition].birth_faulty)
                        return std::unexpected{Failure{BareFailure{invalid_runtime}}};
                    if (!config.items()[definition].defaults_valid)
                        world_.request_admission();
                    world_.birth(definition, space, static_cast<std::uint8_t>(cell.x), static_cast<std::uint8_t>(cell.y),
                                 id, revision);
                    context_.receipts.append(
                        {ItemSpawned{id, selected.item_uid, plan_.origin_item, {placement->anchor.space, cell}}}
                    );
                }
                if (placement->initialized != 0)
                    context_.receipts.append({SpaceReset{placement->initialized, placement->initialized_uid}});
                return done();
            }

            // Whether a Space lies inside an Item's own inventory tree.
            bool inside(const WorldRead &read, Identity space, Identity item) const {
                for (auto room = read.space_row(space); room != no_row;) {
                    const auto owner = read.space(room).owner;
                    if (owner == 0)
                        return false;
                    if (owner == item)
                        return true;
                    const auto row = read.item_row(owner);
                    if (row == no_row)
                        return false;
                    room = read.item_core(row).space;
                }
                return false;
            }

            Applied apply(const SelectedSelfDrop &selected) {
                const auto row = world_.read().item_row(selected.item);
                if (row == no_row)
                    return done();
                const auto placement =
                    resolve_destination(context_, selected.destination, std::nullopt, frame_.anchor, selected.placement);
                if (!placement)
                    return std::unexpected{placement.error()};
                if (placement->refusal)
                    return refused(*placement->refusal);
                const auto read = world_.read();
                if (read.item_hold(row) != 0)
                    return refused(refusal::held(selected.item));
                if (inside(read, placement->anchor.space, selected.item))
                    return refused(refusal::destination("self-inventory"));
                std::vector<Position> cells;
                if (auto refusal = choose_cells(context_, placement->anchor, 1, selected.placement, row, cells)) {
                    const bool full = std::visit([](const auto &entry) { return entry.code; }, *refusal) ==
                                      placement_unavailable;
                    return refused(full ? refusal::destination("full") : std::move(*refusal));
                }
                const auto previous = location_of(read, row);
                const Location next{placement->anchor.space, cells.front()};
                const auto revision = context_.issuer.issue();
                if (next == previous)
                    world_.revise_item(row, revision);
                else
                    world_.relocate_item(row, read.space_row(next.space), static_cast<std::uint8_t>(next.position.x),
                                         static_cast<std::uint8_t>(next.position.y), revision);
                if (placement->initialized != 0)
                    context_.receipts.append({SpaceReset{placement->initialized, placement->initialized_uid}});
                const auto uid = read.config().items()[read.item_core(row).definition].uid;
                context_.receipts.append({ItemPlaced{selected.item, uid, previous, next, selected.item}});
                return done();
            }

            Applied apply(const SelectedNavigation &selected) {
                if (selected.kind == SelectedNavigation::Kind::previous) {
                    if (world_.read().space_row(selected.instance) != no_row)
                        world_.navigate(selected.instance);
                    return done();
                }
                const auto owner = selected.kind == SelectedNavigation::Kind::inventory ? selected.owner : Identity{0};
                const auto initialized = initialize_space(context_, selected.room, owner);
                if (!initialized)
                    return std::unexpected{initialized.error()};
                if (initialized->refusal)
                    return refused(*initialized->refusal);
                if (initialized->space == 0)
                    return done();
                world_.navigate(initialized->space);
                if (initialized->created)
                    context_.receipts.append({SpaceReset{initialized->space, selected.room}});
                return done();
            }

            Applied apply(const SelectedSpaceReset &selected) {
                const auto read = world_.read();
                const auto room = selected.space == 0 ? no_row : read.space_row(selected.space);
                if (room == no_row)
                    return refused(refusal::space(selected.space, selected.target_uid));
                const auto definition = read.config().space(selected.room);
                if (definition == absent_slot)
                    return refused(refusal::space(0, selected.room));
                auto reset = reset_space(context_, room, definition);
                if (!reset)
                    return std::unexpected{reset.error()};
                append_retired(context_.receipts, reset->retired, 0, reset->evacuated_definition);
                context_.receipts.append({SpaceReset{selected.space, selected.room}});
                return done();
            }
        };
    } // namespace

    Applied apply_plan(ApplyContext &context, const SelectedPlan &plan, const OutcomeFrame &frame) {
        return Application(context, plan, frame).run();
    }
} // namespace serakki::inline next
