// long-file: 378 lines; one owner: the presentation state machine, whose command contribution, controls and publication read share its epochs, subject, notice and pending facts.
#include "presentation/service/presentation.hpp"

#include "failure/constant/failure_code.hpp"
#include "numeric/constant/safe_integer.hpp"
#include "presentation/fn/project_interaction.hpp"
#include "view/fn/project_board.hpp"
#include "view/fn/project_detail.hpp"

#include <algorithm>
#include <array>
#include <boost/unordered/unordered_flat_set.hpp>
#include <numeric>

namespace serakki::inline next {
    namespace {
        using failure_code::invalid_runtime;

        // The active definition of a World's current Space, or 0 before any.
        Uid current_definition(const WorldRead &read) {
            return read.space_definition(read.places().current);
        }

        std::optional<Location> location_of(const WorldRead &read, Identity item) {
            const auto row = read.item_row(item);
            return row == no_row ? std::nullopt : std::optional{read.location(row)};
        }

        const std::array<std::uint64_t, 3> *previous_actor(const PreviousBoard &previous, Identity id, Uid definition) {
            const auto found = std::ranges::find_if(previous.actors, [&](const auto &actor) {
                return actor[0] == id && actor[1] == definition;
            });
            return found == previous.actors.end() ? nullptr : &*found;
        }

        const Actor *board_actor(const Board &board, Identity id, Uid definition) {
            const auto found = std::ranges::find_if(board.actors, [&](const Actor &actor) {
                return actor.id == id && actor.item_uid == definition;
            });
            return found == board.actors.end() ? nullptr : &*found;
        }

        // The material a hint shows: as the previous Board showed it, else as the Board shows it now.
        std::optional<Uid> material_of(const PreviousBoard &previous, const Board &board,
                                       const Presentation::Subjected &actor) {
            if (const auto *before = previous_actor(previous, actor.id, actor.definition))
                return static_cast<Uid>((*before)[2]);
            if (const auto *after = board_actor(board, actor.id, actor.definition))
                return after->material_uid;
            return std::nullopt;
        }

        HintActor hint_actor(const Presentation::Subjected &actor, Uid material) {
            return {actor.id, actor.location, {actor.definition, material}};
        }

        struct Cue {
            Sound event;
            double strength;
            unsigned priority;
        };
    } // namespace

    std::expected<Presentation::Delta, Failure> Presentation::prepare(const WorldRead &before, Found found,
                                                                      const WorldRead &after,
                                                                      std::span<const Event> published,
                                                                      std::span<const Receipt> receipts,
                                                                      std::uint64_t sequence,
                                                                      std::uint64_t steps) const {
        Delta delta;
        delta.steps = steps;
        const auto current = after.places().current;
        if (watch_ && !subject_.removed && after.item_row(subject_.item) == no_row) {
            const StateItem *removed = nullptr;
            for (const auto &event : published)
                if (const auto *entry = std::get_if<ItemRemoved>(&event); entry && entry->snapshot.id == subject_.item)
                    removed = &entry->snapshot;
            if (removed) {
                // The Detail follows whatever now stands in the removed Item's cell.
                const auto &cell = removed->location;
                const auto room = after.space_row(cell.space);
                const auto successor =
                    room == no_row ? no_row : after.occupant(room, cell.position.x, cell.position.y);
                delta.subject = successor != no_row ? Subject{after.item_core(successor).id}
                                                    : Subject{removed->id, *removed, sequence};
            }
        }
        bool board_reset = false, rebuilt = false;
        for (const auto &receipt : receipts)
            if (const auto *reset = std::get_if<SpaceReset>(&receipt.event); reset && reset->space == current) {
                board_reset = true;
                rebuilt = rebuilt || !receipt.initialization;
            }
        const CurrentSpaceChanged *navigation = nullptr;
        for (const auto &event : published)
            if ((navigation = std::get_if<CurrentSpaceChanged>(&event)))
                break;
        delta.board_retired =
            found.current != current || found.definition != current_definition(after) || board_reset;
        delta.reset = delta.board_retired;
        if (observation_ && sequence > observed_after_ && (navigation || rebuilt)) {
            if (navigation) {
                delta.navigation = sequence;
                if (const auto destroyed = navigation->destroyed_space_uid.value_or(0); destroyed != 0) {
                    const auto home = after.root_space(after.config().startup().current_space_uid);
                    delta.notice = Notice{sequence, current_definition(after), destroyed, home != 0 && home == current};
                }
            }
            if (rebuilt && !delta.notice)
                delta.notice = Notice{sequence, current_definition(after)};
        }
        if ((delta.reset && (epoch_ == safe_integer || reset_revision_ == safe_integer)) ||
            steps > safe_integer - steps_)
            return std::unexpected{BareFailure{invalid_runtime}};
        if (reset_ || delta.reset || (!observation_ && !watch_))
            return delta;

        const auto watched = delta.subject ? (delta.subject->removed ? Identity{0} : delta.subject->item)
                                           : (subject_.removed ? Identity{0} : subject_.item);
        // A command whose facts would overflow the pending 128 records none and resets instead.
        const auto push = [&](Identity space, auto value) {
            if (facts_.size() + delta.facts.size() == 128) {
                delta.facts.clear();
                delta.reset = true;
            } else if (!delta.reset)
                delta.facts.push_back({sequence, space, value});
        };
        std::array<Cue, 11> cues{};
        std::size_t cue_count = 0;
        const auto cue = [&](Sound event, double strength = 1, unsigned priority = 2) {
            for (std::size_t index = 0; index < cue_count; ++index)
                if (cues[index].event == event) {
                    cues[index].strength = std::min(3.0, std::max(cues[index].strength, strength) + 0.25);
                    return;
                }
            cues[cue_count++] = {event, strength, priority};
        };
        boost::unordered_flat_set<Identity> moved;
        for (const auto &event : published)
            if (const auto *entry = std::get_if<ItemMoved>(&event); entry && entry->location.space == current)
                moved.insert(entry->item_id);
        for (const auto &event : published)
            std::visit(
                [&]<class Fact>(const Fact &entry) {
                    if constexpr (std::is_same_v<Fact, JobStarted>) {
                        if (entry.space != current)
                            return;
                        if (watch_ && entry.owner_item_id == watched)
                            push(entry.space, ProductionStarted{entry.owner_item_id, entry.production_uid});
                        cue(Sound::job__started);
                    } else if constexpr (std::is_same_v<Fact, JobCompleted>) {
                        if (entry.space == current)
                            cue(Sound::job__completed, 2, 3);
                    } else if constexpr (std::is_same_v<Fact, JobAborted>) {
                        if (entry.space == current)
                            cue(Sound::job__aborted, 2, 3);
                    } else if constexpr (std::is_same_v<Fact, ItemConsumed>) {
                        if (entry.space != current)
                            return;
                        push(entry.space, MaterialConsumed{entry.source_item_id, entry.owner_item_id, entry.item_uid});
                        cue(Sound::item__consumed);
                    } else if constexpr (std::is_same_v<Fact, ItemInteracted>) {
                        if (entry.space != current)
                            return;
                        if (entry.via) {
                            const auto source = location_of(before, entry.source_item_id);
                            const auto target = location_of(before, entry.target_item_id)
                                                    .value_or(entry.target_location.value_or(Location{}));
                            if (source && target.space != 0)
                                push(entry.space,
                                     MoveContact{{entry.source_item_id, entry.source_item_uid, *source},
                                                 {entry.target_item_id, entry.target_item_uid, target}});
                        }
                        cue(Sound::item__interacted, 2, 3);
                    } else if constexpr (std::is_same_v<Fact, ItemPlaced> || std::is_same_v<Fact, ItemSpawned>) {
                        if (entry.location.space != current)
                            return;
                        const auto origin =
                            entry.origin_item_id != 0 ? location_of(before, entry.origin_item_id) : std::nullopt;
                        push(entry.location.space,
                             PlacementOrigin{{entry.item_id, entry.item_uid, entry.location},
                                             origin ? std::optional{HintOrigin{entry.origin_item_id, *origin}}
                                                    : std::nullopt});
                        if constexpr (std::is_same_v<Fact, ItemSpawned>)
                            cue(Sound::item__spawned);
                        else if (!moved.contains(entry.item_id))
                            cue(Sound::item__placed);
                    } else if constexpr (std::is_same_v<Fact, ItemMoved>) {
                        if (entry.location.space == current)
                            cue(Sound::item__moved);
                    } else if constexpr (std::is_same_v<Fact, ItemSwapped>) {
                        if (entry.source_location.space == current)
                            cue(Sound::item__swapped);
                    } else if constexpr (std::is_same_v<Fact, ItemDisappeared>) {
                        if (entry.location.space == current)
                            cue(Sound::item__disappeared, 1, 3);
                    } else if constexpr (std::is_same_v<Fact, CurrentSpaceChanged>)
                        cue(Sound::current_space__changed, 1, 1);
                },
                event
            );
        // More than six cues keep the six of highest priority in first-occurrence order.
        std::array<std::size_t, 11> order{};
        std::iota(order.begin(), order.begin() + cue_count, std::size_t{0});
        std::size_t kept = cue_count;
        if (cue_count > 6) {
            std::stable_sort(order.begin(), order.begin() + cue_count,
                             [&](auto left, auto right) { return cues[left].priority > cues[right].priority; });
            kept = 6;
            std::sort(order.begin(), order.begin() + kept);
        }
        for (std::size_t index = 0; index < kept; ++index)
            push(current, Audio{cues[order[index]].event, cues[order[index]].strength});
        if (delta.reset && reset_revision_ == safe_integer)
            return std::unexpected{BareFailure{invalid_runtime}};
        return delta;
    }

    void Presentation::commit(Delta delta) {
        steps_ += delta.steps;
        if (delta.subject)
            subject_ = std::move(*delta.subject);
        // An ordinary navigation clears an old notice; a rebuild or an evacuation replaces it.
        if (delta.navigation || delta.notice)
            notice_ = delta.notice;
        if (delta.navigation)
            navigation_ = delta.navigation;
        if (delta.board_retired)
            ++epoch_;
        if (delta.reset) {
            reset_ = true;
            ++reset_revision_;
            facts_.clear();
        } else
            facts_.insert(facts_.end(), delta.facts.begin(), delta.facts.end());
    }

    std::optional<Failure> Presentation::set_view(std::uint64_t revision, std::optional<std::uint64_t> observation,
                                                  std::optional<std::uint64_t> watch, Identity target,
                                                  std::uint64_t sequence) {
        if (revision <= revision_)
            return std::nullopt;
        if (observation != observation_) {
            if (auto failure = reset())
                return failure;
            notice_.reset();
            navigation_.reset();
            observed_after_ = sequence;
        }
        if (watch != watch_)
            subject_ = {target};
        revision_ = revision;
        observation_ = observation;
        watch_ = watch;
        return std::nullopt;
    }

    std::optional<Failure> Presentation::reset() {
        if (reset_revision_ == safe_integer)
            return Failure{BareFailure{invalid_runtime}};
        ++reset_revision_;
        reset_ = true;
        navigation_baseline_ = true;
        facts_.clear();
        return std::nullopt;
    }

    bool Presentation::consume(std::uint64_t through, std::uint64_t revision, std::uint64_t reset_revision,
                               std::optional<std::uint64_t> navigation) {
        std::erase_if(facts_, [&](const Fact &fact) { return fact.sequence <= through; });
        if (revision == revision_ && reset_revision == reset_revision_) {
            reset_ = false;
            navigation_baseline_ = false;
        }
        if (navigation && navigation == navigation_)
            navigation_.reset();
        return reset_ || !facts_.empty() || navigation_;
    }

    std::expected<Publication, Failure> Presentation::publish(const WorldRead &read, const PreviousBoard *previous,
                                                              const Lease *lease, bool simple,
                                                              std::uint64_t sequence) const {
        Publication publication{sequence, revision_, steps_, reset_, reset_revision_};
        if (!navigation_baseline_ && navigation_)
            publication.live_current_space_changed.value = NavigationChange{*navigation_};
        auto &view = publication.view;
        const auto current = read.places().current;
        if (observation_) {
            const auto room = read.space_row(current);
            if (room == no_row) {
                FailureFields fields;
                fields.space = current;
                return std::unexpected{Failure{ReferencedFailure{failure_code::space_not_found, std::move(fields)}}};
            }
            Nullable<NavigationNotice> notice;
            if (notice_)
                notice.value = notice_->destroyed != 0
                                   ? NavigationNotice{NavigationDestroyed{notice_->sequence, notice_->destroyed,
                                                                          notice_->destination, notice_->home}}
                                   : NavigationNotice{NavigationRebuilt{notice_->sequence, notice_->destination}};
            auto board = project_board(read, room, epoch_, notice);
            if (!board)
                return std::unexpected{board.error()};
            view.board.value = std::move(*board);
        }
        if (watch_) {
            auto detail = project_detail(
                read, *watch_, {subject_.item, subject_.removed ? &*subject_.removed : nullptr, subject_.removed_at}
            );
            if (!detail)
                return std::unexpected{detail.error()};
            view.detail.value = std::move(*detail);
        }
        if (lease) {
            auto interaction = project_interaction(read, *lease, simple);
            if (!interaction)
                return std::unexpected{interaction.error()};
            view.interaction = std::move(*interaction);
        }
        if (reset_)
            return publication;
        const auto on_board = [&](Identity item) {
            const auto location = location_of(read, item);
            return location && location->space == current;
        };
        const Board *board = view.board.value ? &*view.board.value : nullptr;
        for (const auto &fact : facts_) {
            if (board) {
                if (!previous || previous->board_epoch != epoch_ || fact.space != current)
                    continue;
            } else {
                const auto *started = std::get_if<ProductionStarted>(&fact.value);
                if (!started || !watch_ || subject_.removed || started->owner != subject_.item)
                    continue;
            }
            std::visit(
                [&]<class Value>(const Value &value) {
                    if constexpr (std::is_same_v<Value, ProductionStarted>)
                        view.hints.emplace_back(
                            ProductionStartedHint{fact.sequence, fact.space, value.owner, value.production}
                        );
                    else if constexpr (std::is_same_v<Value, Audio>)
                        view.hints.emplace_back(AudioHint{fact.sequence, fact.space, value.event, value.strength});
                    else if constexpr (std::is_same_v<Value, MaterialConsumed>) {
                        if (previous->space == current && previous_actor(*previous, value.source, value.definition) &&
                            !on_board(value.source) && on_board(value.owner))
                            view.hints.emplace_back(
                                MaterialConsumedHint{fact.sequence, fact.space, value.source, value.owner}
                            );
                    } else if constexpr (std::is_same_v<Value, MoveContact>) {
                        const auto source = material_of(*previous, *board, value.source);
                        const auto target = material_of(*previous, *board, value.target);
                        if (source && target)
                            view.hints.emplace_back(MoveContactHint{fact.sequence, fact.space,
                                                                    hint_actor(value.source, *source),
                                                                    hint_actor(value.target, *target)});
                    } else {
                        const auto &item = value.item;
                        const auto *visible = board_actor(*board, item.id, item.definition);
                        if (!visible || visible->x != item.location.position.x ||
                            visible->y != item.location.position.y)
                            return;
                        PlacementOriginHint hint{fact.sequence, fact.space, hint_actor(item, visible->material_uid)};
                        if (const auto &origin = value.origin;
                            origin && origin->location.space == current &&
                            (std::ranges::any_of(previous->actors,
                                                 [&](const auto &actor) { return actor[0] == origin->item_id; }) ||
                             on_board(origin->item_id)))
                            hint.origin = *origin;
                        view.hints.emplace_back(std::move(hint));
                    }
                },
                fact.value
            );
        }
        return publication;
    }
} // namespace serakki::inline next
