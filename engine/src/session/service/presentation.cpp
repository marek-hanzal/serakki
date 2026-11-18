#include "session/service/presentation.hpp"
#include "game_error/error/failure.hpp"
#include <algorithm>
#include <array>
#include <type_traits>
#include <unordered_set>
#include <utility>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
Json location(BoardLocation value) {
    return {{"space", value.space}, {"position", {{"x", value.x}, {"y", value.y}}}};
}
DefinitionId current_definition(const WorldRead &read) {
    const auto room = read.find_room(read.current_space());
    return room ? read.catalog().space_at(read.room_active_definition(*room)).uid : 0;
}
Json actor_location(Identity id, DefinitionId uid, BoardLocation value) {
    return {{"itemId", id}, {"itemUid", uid}, {"location", location(value)}};
}
struct Cue {
    std::string_view event;
    double strength = 1;
    unsigned priority = 2;
};
const Json *actor(const Json &board, Identity id, DefinitionId definition) {
    if (board.is_null())
        return nullptr;
    for (const auto &value : board.at("actors"))
        if (value.at("id") == id && value.at("itemUid") == definition)
            return &value;
    return nullptr;
}
Json appearance(const Json &previous, const Json &current, Identity id, DefinitionId uid) {
    auto selected = actor(previous, id, uid);
    if (!selected)
        selected = actor(current, id, uid);
    return selected ? Json{{"itemUid", uid}, {"materialUid", selected->at("materialUid")}}
                    : Json(nullptr);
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
            const auto successor =
                after.occupant(removed->location.space, removed->location.x, removed->location.y);
            delta.subject = successor ? GameView::DetailSubject{after.item_id(*successor), {}, 0}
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
                          current_definition(before) != current_definition(after) || board_reset;
    delta.reset = delta.board_retired;
    if (observation_ && sequence > observed_after_ && (navigation || rebuilt)) {
        delta.notice = Json(nullptr);
        if (navigation) {
            delta.navigation = sequence;
            if (navigation->destroyed_definition) {
                const auto root = after.find_address(0, home);
                delta.notice =
                    Json{{"sequence", sequence},
                         {"reason", "destroyed"},
                         {"destroyedSpaceUid", navigation->destroyed_definition},
                         {"destinationSpaceUid", current_definition(after)},
                         {"home", root && after.room_id(*root) == after.current_space()}};
            }
        }
        if (rebuilt && (!navigation || !navigation->destroyed_definition))
            delta.notice = Json{{"sequence", sequence},
                                {"reason", "rebuilt"},
                                {"destinationSpaceUid", current_definition(after)}};
    }
    if ((delta.reset && (epoch_ == last_identity || reset_revision_ == last_identity)) ||
        steps > last_identity - steps_)
        throw Failure(FailureCode::runtime, "Presentation counter exhausted.");
    if (reset_ || delta.reset || (!observation_ && !watch_))
        return delta;

    const auto watched = delta.subject
                             ? (delta.subject->removed ? Identity{0} : delta.subject->item)
                             : (subject_.removed ? Identity{0} : subject_.item);
    const auto push = [&](Json value) {
        if (facts_.size() + delta.facts.size() == 128) {
            delta.facts.clear();
            delta.reset = true;
        } else if (!delta.reset)
            delta.facts.push_back(std::move(value));
    };
    const auto old_location = [&](Identity id) -> std::optional<BoardLocation> {
        const auto item = before.find_item(id);
        return item ? std::optional{before.location(*item)} : std::nullopt;
    };
    std::array<Cue, 11> cues{};
    std::size_t cue_count = 0;
    const auto cue = [&](std::string_view event, double strength = 1, unsigned priority = 2) {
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
                            push({{"kind", "production-started"},
                                  {"sequence", sequence},
                                  {"space", entry.space},
                                  {"ownerItemId", entry.owner},
                                  {"productionUid", entry.recipe}});
                        cue("job:started");
                    } else if (entry.event == WorkEvent::completed)
                        cue("job:completed", 2, 3);
                    else
                        cue("job:aborted", 2, 3);
                } else if constexpr (std::is_same_v<T, ConsumptionRecord>) {
                    if (entry.space != after.current_space())
                        return;
                    push({{"kind", "material-consumed"},
                          {"sequence", sequence},
                          {"space", entry.space},
                          {"sourceItemId", entry.source},
                          {"ownerItemId", entry.consumer},
                          {"sourceItemUid", entry.definition}});
                    cue("item:consumed");
                } else if constexpr (std::is_same_v<T, InteractionRecord>) {
                    if (entry.space != after.current_space())
                        return;
                    if (entry.via_move) {
                        const auto source = old_location(entry.source);
                        const auto target =
                            old_location(entry.target).value_or(entry.target_location);
                        if (source && target.space)
                            push({{"kind", "move-contact"},
                                  {"sequence", sequence},
                                  {"space", entry.space},
                                  {"source",
                                   actor_location(entry.source, entry.source_definition, *source)},
                                  {"target",
                                   actor_location(entry.target, entry.target_definition, target)}});
                    }
                    cue("item:interacted", 2, 3);
                } else if constexpr (std::is_same_v<T, PlacementRecord> ||
                                     std::is_same_v<T, CreationRecord>) {
                    if (entry.location.space != after.current_space())
                        return;
                    Json value{
                        {"kind", "placement-origin"},
                        {"sequence", sequence},
                        {"space", entry.location.space},
                        {"item", actor_location(entry.item, entry.definition, entry.location)}};
                    if (entry.origin)
                        if (const auto origin = old_location(entry.origin))
                            value["origin"] = {{"itemId", entry.origin},
                                               {"location", location(*origin)}};
                    push(std::move(value));
                    if constexpr (std::is_same_v<T, CreationRecord>)
                        cue("item:spawned");
                    else if (!moved.contains(entry.item))
                        cue("item:placed");
                } else if constexpr (std::is_same_v<T, MovementRecord>) {
                    if (entry.location.space == after.current_space())
                        cue("item:moved");
                } else if constexpr (std::is_same_v<T, SwapRecord>) {
                    if (entry.source_location.space == after.current_space())
                        cue("item:swapped");
                } else if constexpr (std::is_same_v<T, RetirementRecord>) {
                    if (entry.location.space == after.current_space())
                        cue("item:disappeared", 1, 3);
                } else if constexpr (std::is_same_v<T, NavigationRecord>)
                    cue("current-space:changed", 1, 1);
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
        push({{"kind", "audio"},
              {"sequence", sequence},
              {"space", after.current_space()},
              {"event", cues[index].event},
              {"strength", cues[index].strength}});
    if (delta.reset && reset_revision_ == last_identity)
        throw Failure(FailureCode::runtime, "Presentation reset counter exhausted.");
    return delta;
}

// prepare() caps pending plus new facts at 128; construction reserves that capacity.
// JSON moves within it cannot allocate, so publication remains nonthrowing after World commit.
// NOLINTNEXTLINE(bugprone-exception-escape)
void Presentation::committed(Delta delta) noexcept {
    steps_ += delta.steps;
    if (delta.subject)
        subject_ = std::move(*delta.subject);
    if (delta.invalidation && interaction_) {
        interaction_->invalidated = *delta.invalidation;
        interaction_->hold = 0;
    }
    if (delta.notice)
        notice_ = std::move(*delta.notice);
    if (delta.navigation)
        navigation_ = delta.navigation;
    if (delta.board_retired)
        ++epoch_;
    if (delta.reset) {
        reset_ = true;
        ++reset_revision_;
        facts_.clear();
    } else
        for (auto &fact : delta.facts)
            facts_.push_back(std::move(fact));
}
void Presentation::set_selection(std::uint64_t revision, std::optional<std::uint64_t> observation,
                                 std::optional<std::uint64_t> watch, Identity target,
                                 std::uint64_t sequence) {
    if (revision <= revision_)
        return;
    if (observation != observation_) {
        reset();
        notice_ = nullptr;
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
                           std::uint64_t reset_revision, std::optional<std::uint64_t> navigation) {
    std::erase_if(facts_, [&](const auto &fact) {
        return fact.at("sequence").template get<std::uint64_t>() <= sequence;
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
Json Presentation::detail_context() const {
    return {{"watchId", watch_ ? Json(*watch_) : Json(nullptr)},
            {"ownerItemId", watch_ && !subject_.removed ? Json(subject_.item) : Json(nullptr)}};
}
Json Presentation::projection(GameView &view, const WorldRead &read, const Json &previous,
                              bool simple) {
    Json board =
        observation_ ? view.board(read, read.current_space(), epoch_, notice_) : Json(nullptr);
    Json detail = watch_ ? view.detail(read, *watch_, subject_) : Json(nullptr);
    Json interaction = interaction_ ? view.interaction(read, *interaction_, simple) : Json(nullptr);
    Json hints = Json::array();
    if (!reset_)
        for (const auto &fact : facts_) {
            if (board.is_null()) {
                if (fact.at("kind") == "production-started" && watch_ && !subject_.removed &&
                    fact.at("ownerItemId") == subject_.item)
                    hints.push_back(fact);
                continue;
            }
            if (previous.is_null() || previous.at("boardEpoch") != epoch_ ||
                fact.at("space") != read.current_space())
                continue;
            const auto &kind = fact.at("kind").get_ref<const std::string &>();
            if (kind == "audio" || kind == "production-started") {
                hints.push_back(fact);
                continue;
            }
            if (kind == "material-consumed") {
                if (previous.at("space") != read.current_space() ||
                    !actor(previous, fact.at("sourceItemId").get<Identity>(),
                           fact.at("sourceItemUid").get<DefinitionId>()))
                    continue;
                const bool source_live =
                    std::ranges::any_of(board.at("actors"), [&](const auto &value) {
                        return value.at("id") == fact.at("sourceItemId");
                    });
                const bool owner_live =
                    std::ranges::any_of(board.at("actors"), [&](const auto &value) {
                        return value.at("id") == fact.at("ownerItemId");
                    });
                if (source_live || !owner_live)
                    continue;
                auto hint = fact;
                hint.erase("sourceItemUid");
                hints.push_back(std::move(hint));
            } else if (kind == "move-contact") {
                auto hint = fact;
                bool visible = true;
                for (const auto *key : {"source", "target"}) {
                    auto &value = hint.at(key);
                    const auto image =
                        appearance(previous, board, value.at("itemId").get<Identity>(),
                                   value.at("itemUid").get<DefinitionId>());
                    if (image.is_null()) {
                        visible = false;
                        break;
                    }
                    value.erase("itemUid");
                    value["appearance"] = image;
                }
                if (visible)
                    hints.push_back(std::move(hint));
            } else if (kind == "placement-origin") {
                const auto &item = fact.at("item");
                const auto *visible = actor(board, item.at("itemId").get<Identity>(),
                                            item.at("itemUid").get<DefinitionId>());
                if (!visible || visible->at("position") != item.at("location").at("position"))
                    continue;
                auto hint = fact;
                hint["item"].erase("itemUid");
                hint["item"]["appearance"] = {{"itemUid", visible->at("itemUid")},
                                              {"materialUid", visible->at("materialUid")}};
                if (hint.contains("origin")) {
                    const auto &origin = hint.at("origin");
                    const auto id = origin.at("itemId").get<Identity>();
                    const auto visible_id = [&](const Json &value) {
                        return std::ranges::any_of(value.at("actors"), [&](const auto &entry) {
                            return entry.at("id") == id;
                        });
                    };
                    if (origin.at("location").at("space") != read.current_space() ||
                        (!visible_id(previous) && !visible_id(board)))
                        hint.erase("origin");
                }
                hints.push_back(std::move(hint));
            }
        }
    return {{"board", std::move(board)},
            {"detail", std::move(detail)},
            {"interaction", std::move(interaction)},
            {"hints", std::move(hints)}};
}
} // namespace serakki
