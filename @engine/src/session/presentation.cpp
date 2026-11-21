// long-file: 550 lines; presentation publication state, zero-rewind cosmetic hint aggregation (cap 128), audio cue priority, and view witness diffing.
#include "session/presentation.hpp"

#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/flat_map.hpp"
#include "protocol/skb2_writer.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <algorithm>
#include <array>
#include <type_traits>
#include <utility>
#include <cstddef>
#include <string>

namespace neon {

namespace {

DefUid cur_space_def_uid(const World &w) noexcept {
    const Slot sp = w.find_space(w.current_space());
    return sp != kNoSlot ? w.config().space(w.space(sp).active_def).uid : 0;
}

template <typename Actor>
const Actor *find_actor(const std::vector<Actor> &actors, Identity id, DefUid uid) noexcept {
    for (const auto &a : actors) {
        if (a.id == id && a.item_uid == uid) return &a;
    }
    return nullptr;
}

std::optional<DefUid> find_material(
    const Presentation::ObservedBoard &prev,
    const BoardView &cur,
    const SemanticDropSource &actor
) noexcept {
    if (const auto *b = find_actor(prev.actors, actor.id, actor.def_uid)) return b->material_uid;
    if (const auto *a = find_actor(cur.actors, actor.id, actor.def_uid)) return a->material_uid;
    return {};
}

void write_hint_actor(Skb2Writer &w, const SemanticDropSource &a, DefUid mat_uid) {
    w.object(3);
    w.field("itemId", a.id);
    w.key("location");
    w.val_loc(a.location);
    w.key("appearance");
    w.object(2);
    w.field("itemUid", a.def_uid);
    w.field("materialUid", mat_uid);
}

} // namespace

InteractionInvalidation Presentation::check_invalidation(const World &world) const noexcept {
    if (!interaction_ || interaction_->invalidated != InteractionInvalidation::none)
        return InteractionInvalidation::none;
    const auto &v = *interaction_;
    const Slot s = world.find_item(v.source.id);
    if (s == kNoSlot || world.item_uid(s) != v.source.def_uid)
        return InteractionInvalidation::unavailable;
    if (world.item_loc(s) != v.source.location) return InteractionInvalidation::moved;
    return (v.hold && world.item_hold(s) != v.hold) ? InteractionInvalidation::unavailable
                                                    : InteractionInvalidation::none;
}

Presentation::Delta Presentation::prepare_delta(
    const World &world,
    Identity before_cur,
    DefUid before_def,
    Identity base_cursor,
    const ReceiptArena &arena,
    std::span<const std::uint32_t> published,
    std::uint64_t next_seq,
    std::uint64_t steps,
    DefUid home_uid
) const {
    Delta delta{};
    delta.steps = steps;
    const auto inv = check_invalidation(world);
    if (inv != InteractionInvalidation::none) delta.invalidation = inv;

    if (watch_ && !subject_.removed && world.find_item(subject_.item_id) == kNoSlot) {
        const CapturedItem *removed = nullptr;
        for (std::uint32_t idx : published) {
            if (const auto *rm = std::get_if<RemoveReceipt>(&arena.at(idx))) {
                const auto &cap = arena.capture(rm->capture);
                if (cap.id == subject_.item_id) removed = &cap;
            }
        }
        if (removed) {
            const Slot sp = world.find_space(removed->location.space);
            const Slot succ =
                sp != kNoSlot ? world.occupant_at(sp, removed->location.x, removed->location.y) : kNoSlot;
            delta.subject = succ != kNoSlot
                                ? DetailSubject{world.item_id(succ), {}, 0}
                                : DetailSubject{removed->id, *removed, next_seq};
        }
    }

    const Identity after_cur = world.current_space();
    const DefUid after_def = cur_space_def_uid(world);

    bool initialized = false;
    bool rebuilt = false;
    const NavReceipt *nav = nullptr;

    // Single pass over published (skipping CounterReceiptEv!) to detect reset/nav AND collect
    // the small set of pre-command IDs / moved items in after_cur.
    auto &needed_old_ids = scratch_old_ids_;
    auto &moved_items = scratch_moved_items_;
    needed_old_ids.clear();
    moved_items.clear();
    const bool want_hints = !reset_ && (observation_ || watch_);

    for (std::uint32_t idx : published) {
        const auto &r = arena.at(idx);
        if (std::holds_alternative<CounterReceiptEv>(r)) continue;
        if (const auto *rs = std::get_if<ResetReceipt>(&r)) {
            if (rs->space == after_cur) {
                initialized = initialized || rs->initialization;
                rebuilt = rebuilt || !rs->initialization;
            }
        } else if (const auto *nv = std::get_if<NavReceipt>(&r)) {
            if (!nav) nav = nv;
        } else if (want_hints) {
            if (const auto *ir = std::get_if<InteractionReceipt>(&r)) {
                if (ir->space == after_cur && ir->via_move) {
                    if (ir->source <= base_cursor) needed_old_ids.push_back(ir->source);
                    if (ir->target <= base_cursor) needed_old_ids.push_back(ir->target);
                }
            } else if (const auto *pr = std::get_if<PlaceReceipt>(&r)) {
                if (pr->location.space == after_cur && pr->origin && pr->origin <= base_cursor)
                    needed_old_ids.push_back(pr->origin);
            } else if (const auto *sr = std::get_if<SpawnReceipt>(&r)) {
                if (sr->location.space == after_cur && sr->origin && sr->origin <= base_cursor)
                    needed_old_ids.push_back(sr->origin);
            } else if (const auto *mr = std::get_if<MoveReceipt>(&r)) {
                if (mr->location.space == after_cur) moved_items.push_back(mr->item);
            }
        }
    }

    delta.board_retired = (before_cur != after_cur || before_def != after_def || initialized || rebuilt);
    delta.reset = delta.board_retired;

    if (observation_ && next_seq > observed_after_ && (nav || rebuilt)) {
        if (nav) {
            delta.navigation = LiveNavigation{next_seq, initialized};
            if (nav->destroyed_def != 0) {
                const Slot home_sp = world.find_space_addr(0, home_uid);
                delta.notice = BoardNotice{
                    next_seq,
                    after_def,
                    nav->destroyed_def,
                    home_sp != kNoSlot && world.space(home_sp).id == after_cur,
                };
            }
        }
        if (rebuilt && !delta.notice) delta.notice = BoardNotice{next_seq, after_def, 0, false};
    }

    if ((delta.reset && (epoch_ == kMaxSafeInt || reset_revision_ == kMaxSafeInt)) ||
        steps > kMaxSafeInt - steps_) {
        throw Failure(WireErrorCode::invalid_runtime, "Presentation counter exhausted.");
    }
    if (!want_hints || delta.reset) return delta;

    // Resolve pre-command locations for needed_old_ids in O(arena) WITHOUT rewinding World!
    // Every committed relocation/swap/removal of an existing item emits a receipt carrying its
    // exact pre-mutation location; the first such receipt for each ID IS its pre-command location.
    auto &old_locs = scratch_old_locs_;
    old_locs.clear();
    if (!needed_old_ids.empty()) {
        std::ranges::sort(needed_old_ids);
        needed_old_ids.erase(std::ranges::unique(needed_old_ids).begin(), needed_old_ids.end());
        old_locs.reserve(needed_old_ids.size());
        auto is_needed = [&](Identity id) noexcept {
            return std::ranges::binary_search(needed_old_ids, id);
        };
        auto record_first = [&](Identity id, BoardLoc loc) {
            if (is_needed(id)) (void)old_locs.try_emplace(id, loc);
        };
        const std::size_t arena_n = arena.size();
        for (std::size_t i = 0; i < arena_n && old_locs.size() < needed_old_ids.size(); ++i) {
            const auto &r = arena.at(i);
            if (std::holds_alternative<CounterReceiptEv>(r)) continue;
            if (const auto *mr = std::get_if<MoveReceipt>(&r)) {
                record_first(mr->item, mr->previous);
            } else if (const auto *pr = std::get_if<PlaceReceipt>(&r)) {
                record_first(pr->item, pr->previous);
            } else if (const auto *sw = std::get_if<SwapReceipt>(&r)) {
                record_first(sw->source, sw->source_loc);
                record_first(sw->target, sw->target_loc);
            } else if (const auto *rm = std::get_if<RemoveReceipt>(&r)) {
                const auto &cap = arena.capture(rm->capture);
                record_first(cap.id, cap.location);
            }
        }
        // Any remaining needed ID never moved or retired during this command -> current live loc!
        if (old_locs.size() < needed_old_ids.size()) {
            for (Identity id : needed_old_ids) {
                if (!old_locs.find(id)) {
                    if (const Slot s = world.find_item(id); s != kNoSlot) {
                        old_locs.insert_or_assign(id, world.item_loc(s));
                    }
                }
            }
        }
    }
    auto old_loc = [&](Identity id) -> std::optional<BoardLoc> {
        if (id == 0 || id > base_cursor) return {};
        if (const auto *p = old_locs.find(id)) return *p;
        return {};
    };

    if (moved_items.size() > 1) {
        std::ranges::sort(moved_items);
        moved_items.erase(std::ranges::unique(moved_items).begin(), moved_items.end());
    }
    auto was_moved = [&](Identity id) noexcept {
        return !moved_items.empty() && std::ranges::binary_search(moved_items, id);
    };

    const Identity watched = delta.subject
                                 ? (delta.subject->removed ? Identity{0} : delta.subject->item_id)
                                 : (subject_.removed ? Identity{0} : subject_.item_id);

    auto push = [&](Identity sp, FactPayload payload) {
        if (facts_.size() + delta.facts.size() == 128) {
            delta.facts.clear();
            delta.reset = true;
        } else if (!delta.reset) {
            delta.facts.push_back({next_seq, sp, std::move(payload)});
        }
    };

    struct Cue {
        Sound event;
        double strength;
        unsigned priority;
    };
    std::array<Cue, 11> cues{};
    std::size_t cue_cnt = 0;
    auto add_cue = [&](Sound ev, double str = 1.0, unsigned prio = 2) {
        for (std::size_t i = 0; i < cue_cnt; ++i) {
            if (cues[i].event == ev) {
                cues[i].strength = std::min(3.0, std::max(cues[i].strength, str) + 0.25);
                return;
            }
        }
        cues[cue_cnt++] = {ev, str, prio};
    };

    for (std::uint32_t idx : published) {
        const auto &rec = arena.at(idx);
        if (std::holds_alternative<CounterReceiptEv>(rec)) continue;
        std::visit(
            [&](const auto &e) {
                using T = std::decay_t<decltype(e)>;
                if constexpr (std::is_same_v<T, WorkReceipt>) {
                    if (e.space != after_cur) return;
                    if (e.kind == WorkEventKind::started) {
                        if (watch_ && e.owner == watched) push(e.space, ProdStartedFact{e.owner, e.recipe_uid});
                        add_cue(Sound::job_started);
                    } else if (e.kind == WorkEventKind::completed) {
                        add_cue(Sound::job_completed, 2.0, 3);
                    } else {
                        add_cue(Sound::job_aborted, 2.0, 3);
                    }
                } else if constexpr (std::is_same_v<T, ConsumeReceipt>) {
                    if (e.space != after_cur) return;
                    push(e.space, MatConsumedFact{e.source, e.consumer, e.item_uid});
                    add_cue(Sound::item_consumed);
                } else if constexpr (std::is_same_v<T, InteractionReceipt>) {
                    if (e.space != after_cur) return;
                    if (e.via_move) {
                        const auto sl = old_loc(e.source);
                        const BoardLoc tl = old_loc(e.target).value_or(e.target_loc);
                        if (sl && tl.space) {
                            push(
                                e.space,
                                MoveContactFact{{e.source, e.source_uid, *sl}, {e.target, e.target_uid, tl}}
                            );
                        }
                    }
                    add_cue(Sound::item_interacted, 2.0, 3);
                } else if constexpr (std::is_same_v<T, PlaceReceipt> || std::is_same_v<T, SpawnReceipt>) {
                    if (e.location.space != after_cur) return;
                    const auto ol = e.origin ? old_loc(e.origin) : std::nullopt;
                    push(
                        e.location.space,
                        PlaceOriginFact{
                            {e.item, e.item_uid, e.location},
                            ol ? std::optional{PlaceOriginFact::Origin{e.origin, *ol}} : std::nullopt,
                        }
                    );
                    if constexpr (std::is_same_v<T, SpawnReceipt>)
                        add_cue(Sound::item_spawned);
                    else if (!was_moved(e.item))
                        add_cue(Sound::item_placed);
                } else if constexpr (std::is_same_v<T, MoveReceipt>) {
                    if (e.location.space == after_cur) add_cue(Sound::item_moved);
                } else if constexpr (std::is_same_v<T, SwapReceipt>) {
                    if (e.source_loc.space == after_cur) add_cue(Sound::item_swapped);
                } else if constexpr (std::is_same_v<T, DisappearReceipt>) {
                    if (e.location.space == after_cur) add_cue(Sound::item_disappeared, 1.0, 3);
                } else if constexpr (std::is_same_v<T, NavReceipt>) {
                    add_cue(Sound::space_changed, 1.0, 1);
                }
            },
            rec
        );
    }

    std::array<std::size_t, 11> order{};
    for (std::size_t i = 0; i < cue_cnt; ++i) order[i] = i;
    std::size_t emit_cnt = cue_cnt;
    if (emit_cnt > 6) {
        std::stable_sort(order.begin(), order.begin() + static_cast<std::ptrdiff_t>(cue_cnt), [&](std::size_t a, std::size_t b) {
            return cues[a].priority > cues[b].priority;
        });
        emit_cnt = 6;
        std::sort(order.begin(), order.begin() + 6);
    }
    for (std::size_t i = 0; i < emit_cnt; ++i) {
        push(after_cur, AudioFact{cues[order[i]].event, cues[order[i]].strength});
    }
    if (delta.reset && reset_revision_ == kMaxSafeInt)
        throw Failure(WireErrorCode::invalid_runtime, "Presentation reset counter exhausted.");
    return delta;
}

void Presentation::apply_delta(Delta delta) noexcept {
    steps_ += delta.steps;
    if (delta.subject) subject_ = std::move(*delta.subject);
    if (delta.invalidation && interaction_) {
        interaction_->invalidated = *delta.invalidation;
        interaction_->hold = 0;
    }
    if (delta.navigation || delta.notice) notice_ = delta.notice;
    if (delta.navigation) navigation_ = delta.navigation;
    if (delta.board_retired) ++epoch_;
    if (delta.reset) {
        reset_ = true;
        ++reset_revision_;
        facts_.clear();
    } else {
        for (auto &f : delta.facts) facts_.push_back(std::move(f));
    }
}

void Presentation::set_selection(
    std::uint64_t rev,
    std::optional<std::uint64_t> obs,
    std::optional<std::uint64_t> watch,
    Identity target,
    std::uint64_t cur_seq
) {
    if (rev <= revision_) return;
    if (obs != observation_) {
        reset();
        notice_.reset();
        navigation_.reset();
        observed_after_ = cur_seq;
    }
    if (watch != watch_) subject_ = {target, {}, 0};
    revision_ = rev;
    observation_ = obs;
    watch_ = watch;
}

void Presentation::set_target(std::uint64_t id, std::uint64_t rev, std::optional<InteractionTargetView> tgt) {
    if (!interaction_ || interaction_->id != id ||
        interaction_->invalidated != InteractionInvalidation::none || rev <= interaction_->target_rev)
        return;
    interaction_->target_rev = rev;
    interaction_->target = std::move(tgt);
}

void Presentation::retire_interaction(std::uint64_t id) noexcept {
    retired_ = retired_ ? std::max(*retired_, id) : id;
    if (interaction_ && interaction_->id == id) interaction_.reset();
}

void Presentation::consume(
    std::uint64_t through_seq,
    std::uint64_t rev,
    std::uint64_t reset_rev,
    std::optional<std::uint64_t> nav_seq
) {
    std::erase_if(facts_, [&](const Fact &f) { return f.sequence <= through_seq; });
    if (rev == revision_ && reset_rev == reset_revision_) {
        reset_ = false;
        navigation_baseline_ = false;
    }
    if (navigation_ && nav_seq == navigation_->sequence) navigation_.reset();
}

void Presentation::reset() {
    if (reset_revision_ == kMaxSafeInt)
        throw Failure(WireErrorCode::invalid_runtime, "Presentation reset counter exhausted.");
    ++reset_revision_;
    reset_ = true;
    navigation_baseline_ = true;
    facts_.clear();
}

std::string_view Presentation::sound_name(Sound s) noexcept {
    switch (s) {
    case Sound::job_started: return "job:started";
    case Sound::job_completed: return "job:completed";
    case Sound::job_aborted: return "job:aborted";
    case Sound::item_consumed: return "item:consumed";
    case Sound::item_interacted: return "item:interacted";
    case Sound::item_spawned: return "item:spawned";
    case Sound::item_placed: return "item:placed";
    case Sound::item_moved: return "item:moved";
    case Sound::item_swapped: return "item:swapped";
    case Sound::item_disappeared: return "item:disappeared";
    case Sound::space_changed: return "current-space:changed";
    }
    std::unreachable();
}

void Presentation::write_detail_context(Skb2Writer &w) const {
    w.object(2);
    if (watch_)
        w.field("watchId", *watch_);
    else
        w.field("watchId", nullptr);
    if (watch_ && !subject_.removed)
        w.field("ownerItemId", subject_.item_id);
    else
        w.field("ownerItemId", nullptr);
}

void Presentation::write_projection(
    Skb2Writer &w,
    ProjectionService &proj,
    World &world,
    const ObservedBoard *prev,
    bool simple_mode
) {
    const Identity space = world.current_space();
    const auto board = observation_ ? std::optional{proj.build_board(world, space)} : std::nullopt;

    w.object(4);
    w.key("board");
    if (board)
        ProjectionService::write_board(w, *board, epoch_, notice_);
    else
        w.null_val();

    w.key("detail");
    if (watch_)
        proj.write_detail(w, world, *watch_, subject_);
    else
        w.null_val();

    w.key("interaction");
    if (interaction_)
        proj.write_interaction(w, world, *interaction_, simple_mode);
    else
        w.null_val();

    w.key("hints");
    const std::size_t off = w.open_array();
    std::size_t count = 0;

    auto on_board = [&](Identity id) noexcept {
        const Slot s = world.find_item(id);
        return s != kNoSlot && world.item_loc(s).space == space;
    };

    if (!reset_) {
        for (const auto &fact : facts_) {
            if (board) {
                if (!prev || prev->epoch != epoch_ || fact.space != space) continue;
            } else {
                const auto *ps = std::get_if<ProdStartedFact>(&fact.payload);
                if (!ps || !watch_ || subject_.removed || ps->owner != subject_.item_id) continue;
            }
            auto header = [&](std::string_view kind, std::size_t extra) {
                w.object(3 + extra);
                w.field("kind", kind);
                w.field("sequence", fact.sequence);
                w.field("space", fact.space);
                ++count;
            };
            std::visit(
                [&](const auto &v) {
                    using T = std::decay_t<decltype(v)>;
                    if constexpr (std::is_same_v<T, ProdStartedFact>) {
                        header("production-started", 2);
                        w.field("ownerItemId", v.owner);
                        w.field("productionUid", v.recipe);
                    } else if constexpr (std::is_same_v<T, AudioFact>) {
                        header("audio", 2);
                        w.field("event", sound_name(v.event));
                        w.field("strength", v.strength);
                    } else if constexpr (std::is_same_v<T, MatConsumedFact>) {
                        if (prev->space != space || !find_actor(prev->actors, v.source, v.item_uid) ||
                            on_board(v.source) || !on_board(v.owner))
                            return;
                        header("material-consumed", 2);
                        w.field("sourceItemId", v.source);
                        w.field("ownerItemId", v.owner);
                    } else if constexpr (std::is_same_v<T, MoveContactFact>) {
                        const auto sm = find_material(*prev, *board, v.source);
                        const auto tm = find_material(*prev, *board, v.target);
                        if (!sm || !tm) return;
                        header("move-contact", 2);
                        w.key("source");
                        write_hint_actor(w, v.source, *sm);
                        w.key("target");
                        write_hint_actor(w, v.target, *tm);
                    } else if constexpr (std::is_same_v<T, PlaceOriginFact>) {
                        const auto *vis = find_actor(board->actors, v.item.id, v.item.def_uid);
                        if (!vis || vis->pos != GridPos{v.item.location.x, v.item.location.y}) return;
                        const bool show_orig =
                            v.origin && v.origin->location.space == space &&
                            (std::ranges::any_of(prev->actors, [&](const ObservedActor &a) {
                                 return a.id == v.origin->item;
                             }) ||
                             on_board(v.origin->item));
                        header("placement-origin", show_orig ? 2 : 1);
                        w.key("item");
                        write_hint_actor(w, v.item, vis->material_uid);
                        if (show_orig) {
                            w.key("origin");
                            w.object(2);
                            w.field("itemId", v.origin->item);
                            w.key("location");
                            w.val_loc(v.origin->location);
                        }
                    }
                },
                fact.payload
            );
        }
    }
    w.close_array(off, count);
}

} // namespace neon
