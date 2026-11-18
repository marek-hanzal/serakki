#include "session/service/presentation.hpp"
#include "game_error/error/failure.hpp"
#include "wire/service/binary_reply.hpp"
#include <algorithm>
#include <array>
#include <type_traits>
#include <unordered_set>
#include <utility>

namespace serakki {
    namespace {
        DefinitionId current_definition(const WorldRead &read) {
            const auto room = read.find_room(read.current_space());
            return room ? read.catalog().space_at(read.room_active_definition(*room)).uid : 0;
        }

        template <typename Actor>
        const Actor *find_actor(const std::vector<Actor> &actors, Identity id,
                                DefinitionId definition) {
            const auto found = std::ranges::find_if(actors, [&](const auto &value) {
                return value.id == id && value.definition == definition;
            });
            return found != actors.end() ? &*found : nullptr;
        }

        std::optional<DefinitionId> material_for(const Presentation::ObservedBoard &previous,
                                                 const GameView::Board &current,
                                                 const SemanticDropSource &actor) {
            if (const auto *before = find_actor(previous.actors, actor.id, actor.definition))
                return before->material;
            if (const auto *after = find_actor(current.actors, actor.id, actor.definition))
                return after->material;
            return {};
        }

        void append_hint_actor(BinaryReplyWriter &output, const SemanticDropSource &actor,
                               DefinitionId material) {
            output.object(3);
            output.field("itemId", actor.id);
            output.text("location");
            output.value_location(actor.location);
            output.text("appearance");
            output.object(2);
            output.field("itemUid", actor.definition);
            output.field("materialUid", material);
        }
    } // namespace

    GameView::Invalidation Presentation::invalidation(const WorldRead &read) const {
        if (!interaction_ || interaction_->invalidated != GameView::Invalidation::none)
            return GameView::Invalidation::none;
        const auto &value = *interaction_;
        const auto item = read.find_item(value.source.id);
        if (!item || read.item_definition(*item) != value.source.definition)
            return GameView::Invalidation::unavailable;
        if (read.location(*item) != value.source.location)
            return GameView::Invalidation::moved;
        return value.hold && read.hold(*item) != value.hold ? GameView::Invalidation::unavailable
                                                            : GameView::Invalidation::none;
    }

    Presentation::Delta Presentation::prepare(const WorldRead &before, const WorldRead &after,
                                              const ReceiptArena &arena,
                                              std::span<const std::uint32_t> published,
                                              std::uint64_t sequence, std::uint64_t steps,
                                              DefinitionId home) const {
        Delta delta;
        delta.steps = steps;
        const auto invalid = invalidation(after);
        if (invalid != GameView::Invalidation::none)
            delta.invalidation = invalid;
        if (watch_ && !subject_.removed && !after.find_item(subject_.item)) {
            const CapturedItem *removed = nullptr;
            for (const auto index : published)
                if (const auto *entry = std::get_if<RemovalRecord>(&arena.at(index));
                    entry && arena.capture(entry->capture).id == subject_.item)
                    removed = &arena.capture(entry->capture);
            if (removed) {
                const auto successor = after.occupant(removed->location.space,
                                                      removed->location.x,
                                                      removed->location.y);
                delta.subject = successor
                                    ? GameView::DetailSubject{after.item_id(*successor), {}, 0}
                                    : GameView::DetailSubject{removed->id, *removed, sequence};
            }
        }
        bool board_reset = false, rebuilt = false;
        const NavigationRecord *navigation = nullptr;
        for (const auto index : published) {
            const auto &entry = arena.at(index);
            if (const auto *reset = std::get_if<ResetRecord>(&entry);
                reset && reset->space == after.current_space()) {
                board_reset = true;
                rebuilt = rebuilt || !reset->initialization;
            }
            if (!navigation)
                navigation = std::get_if<NavigationRecord>(&entry);
        }
        delta.board_retired = before.current_space() != after.current_space() ||
                              current_definition(before) != current_definition(after) ||
                              board_reset;
        delta.reset = delta.board_retired;
        if (observation_ && sequence > observed_after_ && (navigation || rebuilt)) {
            if (navigation) {
                delta.navigation = sequence;
                if (navigation->destroyed_definition) {
                    const auto root = after.find_address(0, home);
                    delta.notice = GameView::BoardNotice{sequence,
                                                         current_definition(after),
                                                         navigation->destroyed_definition,
                                                         root && after.room_id(*root) ==
                                                                     after.current_space()};
                }
            }
            if (rebuilt && !delta.notice)
                delta.notice = GameView::BoardNotice{sequence, current_definition(after)};
        }
        if ((delta.reset && (epoch_ == last_identity || reset_revision_ == last_identity)) ||
            steps > last_identity - steps_)
            throw Failure(FailureCode::runtime, "Presentation counter exhausted.");
        if (reset_ || delta.reset || (!observation_ && !watch_))
            return delta;

        const auto watched = delta.subject
                                 ? (delta.subject->removed ? Identity{0} : delta.subject->item)
                                 : (subject_.removed ? Identity{0} : subject_.item);
        const auto push = [&](Identity space, FactValue value) {
            if (facts_.size() + delta.facts.size() == 128) {
                delta.facts.clear();
                delta.reset = true;
            } else if (!delta.reset)
                delta.facts.push_back({sequence, space, value});
        };
        const auto old_location = [&](Identity id) -> std::optional<BoardLocation> {
            const auto item = before.find_item(id);
            return item ? std::optional{before.location(*item)} : std::nullopt;
        };

        struct Cue {
            Sound event;
            double strength;
            unsigned priority;
        };

        std::array<Cue, 11> cues{};
        std::size_t cue_count = 0;
        const auto cue = [&](Sound event, double strength = 1, unsigned priority = 2) {
            for (std::size_t index = 0; index < cue_count; ++index)
                if (cues[index].event == event) {
                    cues[index].strength =
                        std::min(3.0, std::max(cues[index].strength, strength) + 0.25);
                    return;
                }
            if (cue_count == cues.size())
                throw std::logic_error("Audio event domain exceeded its closed cue capacity.");
            cues[cue_count++] = {event, strength, priority};
        };
        std::unordered_set<Identity> moved;
        for (const auto index : published)
            if (const auto *entry = std::get_if<MovementRecord>(&arena.at(index));
                entry && entry->location.space == after.current_space())
                moved.insert(entry->item);
        for (const auto index : published)
            std::visit(
                [&](const auto &entry) {
                    using T = std::decay_t<decltype(entry)>;
                    if constexpr (std::is_same_v<T, WorkRecord>) {
                        if (entry.space != after.current_space())
                            return;
                        if (entry.event == WorkEvent::admitted) {
                            if (watch_ && entry.owner == watched)
                                push(entry.space, ProductionStarted{entry.owner, entry.recipe});
                            cue(Sound::job_started);
                        } else if (entry.event == WorkEvent::completed)
                            cue(Sound::job_completed, 2, 3);
                        else
                            cue(Sound::job_aborted, 2, 3);
                    } else if constexpr (std::is_same_v<T, ConsumptionRecord>) {
                        if (entry.space != after.current_space())
                            return;
                        push(entry.space,
                             MaterialConsumed{entry.source, entry.consumer, entry.definition});
                        cue(Sound::item_consumed);
                    } else if constexpr (std::is_same_v<T, InteractionRecord>) {
                        if (entry.space != after.current_space())
                            return;
                        if (entry.via_move) {
                            const auto source = old_location(entry.source);
                            const auto target =
                                old_location(entry.target).value_or(entry.target_location);
                            if (source && target.space)
                                push(entry.space,
                                     MoveContact{{entry.source, entry.source_definition, *source},
                                                 {entry.target, entry.target_definition, target}});
                        }
                        cue(Sound::item_interacted, 2, 3);
                    } else if constexpr (std::is_same_v<T, PlacementRecord> ||
                                         std::is_same_v<T, CreationRecord>) {
                        if (entry.location.space != after.current_space())
                            return;
                        const auto origin =
                            entry.origin ? old_location(entry.origin) : std::nullopt;
                        push(entry.location.space,
                             PlacementOrigin{
                                 {entry.item, entry.definition, entry.location},
                                 origin
                                     ? std::optional{PlacementOrigin::Origin{entry.origin, *origin}}
                                     : std::nullopt});
                        if constexpr (std::is_same_v<T, CreationRecord>)
                            cue(Sound::item_spawned);
                        else if (!moved.contains(entry.item))
                            cue(Sound::item_placed);
                    } else if constexpr (std::is_same_v<T, MovementRecord>) {
                        if (entry.location.space == after.current_space())
                            cue(Sound::item_moved);
                    } else if constexpr (std::is_same_v<T, SwapRecord>) {
                        if (entry.source_location.space == after.current_space())
                            cue(Sound::item_swapped);
                    } else if constexpr (std::is_same_v<T, RetirementRecord>) {
                        if (entry.location.space == after.current_space())
                            cue(Sound::item_disappeared, 1, 3);
                    } else if constexpr (std::is_same_v<T, NavigationRecord>)
                        cue(Sound::space_changed, 1, 1);
                },
                arena.at(index));
        std::vector<std::size_t> order;
        order.reserve(cue_count);
        for (std::size_t index = 0; index < cue_count; ++index)
            order.push_back(index);
        if (order.size() > 6) {
            std::ranges::stable_sort(order, [&](auto left, auto right) {
                return cues[left].priority > cues[right].priority;
            });
            order.resize(6);
            std::ranges::sort(order);
        }
        for (const auto index : order)
            push(after.current_space(), Audio{cues[index].event, cues[index].strength});
        if (delta.reset && reset_revision_ == last_identity)
            throw Failure(FailureCode::runtime, "Presentation reset counter exhausted.");
        return delta;
    }

    // prepare() caps pending plus new facts at 128; construction reserves that capacity.
    // Copying scalar facts within it cannot allocate after World commit.
    // NOLINTNEXTLINE(bugprone-exception-escape)
    void Presentation::committed(Delta delta) noexcept {
        steps_ += delta.steps;
        if (delta.subject)
            subject_ = std::move(*delta.subject);
        if (delta.invalidation && interaction_) {
            interaction_->invalidated = *delta.invalidation;
            interaction_->hold = 0;
        }
        // Ordinary navigation clears an old notice; a rebuild or evacuation replaces it.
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
            for (const auto &fact : delta.facts)
                facts_.push_back(fact);
    }

    void Presentation::set_selection(std::uint64_t revision,
                                     std::optional<std::uint64_t> observation,
                                     std::optional<std::uint64_t> watch, Identity target,
                                     std::uint64_t sequence) {
        if (revision <= revision_)
            return;
        if (observation != observation_) {
            reset();
            notice_.reset();
            navigation_.reset();
            observed_after_ = sequence;
        }
        if (watch != watch_)
            subject_ = {target, {}, 0};
        revision_ = revision;
        observation_ = observation;
        watch_ = watch;
    }

    void Presentation::target(std::uint64_t id, std::uint64_t revision,
                              std::optional<GameView::Target> target) {
        if (!interaction_ || interaction_->id != id ||
            interaction_->invalidated != GameView::Invalidation::none ||
            revision <= interaction_->target_revision)
            return;
        interaction_->target_revision = revision;
        interaction_->target = target;
    }

    void Presentation::retire(std::uint64_t id) noexcept {
        retired_ = retired_ ? std::max(*retired_, id) : id;
        if (interaction_ && interaction_->id == id)
            interaction_.reset();
    }

    void Presentation::consume(std::uint64_t sequence, std::uint64_t revision,
                               std::uint64_t reset_revision,
                               std::optional<std::uint64_t> navigation) {
        std::erase_if(facts_, [&](const auto &fact) {
            return fact.sequence <= sequence;
        });
        if (revision == revision_ && reset_revision == reset_revision_) {
            reset_ = false;
            navigation_baseline_ = false;
        }
        if (navigation && navigation == navigation_)
            navigation_.reset();
    }

    void Presentation::reset() {
        if (reset_revision_ == last_identity)
            throw Failure(FailureCode::runtime, "Presentation reset counter exhausted.");
        ++reset_revision_;
        reset_ = true;
        navigation_baseline_ = true;
        facts_.clear();
    }

    std::string_view Presentation::sound_name(Sound event) {
        switch (event) {
        case Sound::job_started:
            return "job:started";
        case Sound::job_completed:
            return "job:completed";
        case Sound::job_aborted:
            return "job:aborted";
        case Sound::item_consumed:
            return "item:consumed";
        case Sound::item_interacted:
            return "item:interacted";
        case Sound::item_spawned:
            return "item:spawned";
        case Sound::item_placed:
            return "item:placed";
        case Sound::item_moved:
            return "item:moved";
        case Sound::item_swapped:
            return "item:swapped";
        case Sound::item_disappeared:
            return "item:disappeared";
        case Sound::space_changed:
            return "current-space:changed";
        }
        std::unreachable();
    }

    void Presentation::append_detail_context(BinaryReplyWriter &output) const {
        output.object(2);
        if (watch_)
            output.field("watchId", *watch_);
        else
            output.field("watchId", nullptr);
        if (watch_ && !subject_.removed)
            output.field("ownerItemId", subject_.item);
        else
            output.field("ownerItemId", nullptr);
    }

    void Presentation::append_projection(BinaryReplyWriter &output, GameView &view,
                                         const WorldRead &read, const ObservedBoard *previous,
                                         bool simple) {
        const auto space = read.current_space();
        const auto board = observation_ ? std::optional{view.board(read, space)} : std::nullopt;
        output.object(4);
        output.text("board");
        if (board)
            GameView::append_board(output, *board, epoch_, notice_);
        else
            output.null_value();
        output.text("detail");
        if (watch_)
            view.append_detail(output, read, *watch_, subject_);
        else
            output.null_value();
        output.text("interaction");
        if (interaction_)
            view.append_interaction(output, read, *interaction_, simple);
        else
            output.null_value();
        output.text("hints");
        const auto offset = output.open_array();
        std::size_t count = 0;
        const auto on_board = [&](Identity item) {
            const auto live = read.find_item(item);
            return live && read.location(*live).space == space;
        };
        if (!reset_)
            for (const auto &fact : facts_) {
                if (board) {
                    if (!previous || previous->epoch != epoch_ || fact.space != space)
                        continue;
                } else {
                    const auto *started = std::get_if<ProductionStarted>(&fact.value);
                    if (!started || !watch_ || subject_.removed || started->owner != subject_.item)
                        continue;
                }
                const auto header = [&](std::string_view kind, std::size_t fields) {
                    output.object(3 + fields);
                    output.field("kind", kind);
                    output.field("sequence", fact.sequence);
                    output.field("space", fact.space);
                    ++count;
                };
                std::visit(
                    [&](const auto &value) {
                        using T = std::decay_t<decltype(value)>;
                        if constexpr (std::is_same_v<T, ProductionStarted>) {
                            header("production-started", 2);
                            output.field("ownerItemId", value.owner);
                            output.field("productionUid", value.recipe);
                        } else if constexpr (std::is_same_v<T, Audio>) {
                            header("audio", 2);
                            output.field("event", sound_name(value.event));
                            output.field("strength", value.strength);
                        } else if constexpr (std::is_same_v<T, MaterialConsumed>) {
                            if (previous->space != space ||
                                !find_actor(previous->actors, value.source, value.definition) ||
                                on_board(value.source) || !on_board(value.owner))
                                return;
                            header("material-consumed", 2);
                            output.field("sourceItemId", value.source);
                            output.field("ownerItemId", value.owner);
                        } else if constexpr (std::is_same_v<T, MoveContact>) {
                            const auto source = material_for(*previous, *board, value.source);
                            const auto target = material_for(*previous, *board, value.target);
                            if (!source || !target)
                                return;
                            header("move-contact", 2);
                            output.text("source");
                            append_hint_actor(output, value.source, *source);
                            output.text("target");
                            append_hint_actor(output, value.target, *target);
                        } else if constexpr (std::is_same_v<T, PlacementOrigin>) {
                            const auto &item = value.item;
                            const auto *visible =
                                find_actor(board->actors, item.id, item.definition);
                            if (!visible ||
                                visible->position != GridPoint{item.location.x, item.location.y})
                                return;
                            const auto &origin = value.origin;
                            const bool show_origin =
                                origin && origin->location.space == space &&
                                (std::ranges::contains(previous->actors,
                                                       origin->item,
                                                       &ObservedBoard::Actor::id) ||
                                 on_board(origin->item));
                            header("placement-origin", show_origin ? 2 : 1);
                            output.text("item");
                            append_hint_actor(output, item, visible->material);
                            if (show_origin) {
                                output.text("origin");
                                output.object(2);
                                output.field("itemId", origin->item);
                                output.text("location");
                                output.value_location(origin->location);
                            }
                        } else
                            static_assert(std::is_same_v<T, void>);
                    },
                    fact.value);
            }
        output.close_array(offset, count);
    }
} // namespace serakki
