// long-file: 574 lines; Session presentation keeps its transient view state alongside the projection of command records into Board and audio facts.
#include "session/presentation.hpp"
#include "board/fn/occupant.hpp"

#include "space-runtime/schema/space_runtime.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3_writer.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"

#include <algorithm>
#include <array>
#include <type_traits>
#include <utility>
#include <cstddef>
#include <string>

namespace neon {

using serakki::runtime::Runtime;

using serakki::counter::record::CounterChangeRecord;
using serakki::item::record::ConsumeRecord;
using serakki::item::record::DisappearRecord;
using serakki::item::record::InteractionRecord;
using serakki::item::record::MoveRecord;
using serakki::item::record::PlaceRecord;
using serakki::item::record::RemoveRecord;
using serakki::item::record::SpawnRecord;
using serakki::item::record::SwapRecord;
using serakki::job::record::JobRecord;
using serakki::space::record::NavigationRecord;
using serakki::space::record::ResetRecord;

using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::uid::Uid;
using serakki::slot::Slot;

namespace {

Uid cur_space_def_uid(const Runtime &w) noexcept {
    const Slot sp = w.spaces().find(w.current_space());
    return sp != kNoSlot ? w.config().space(w.spaces()[sp].active_def).uid : 0;
}

template <typename Actor>
const Actor *find_actor(const std::vector<Actor> &actors, Identity id, Uid uid) noexcept {
    for (const auto &a : actors) {
        if (a.id == id && a.item_uid == uid) return &a;
    }
    return nullptr;
}

std::optional<Uid> find_material(
    const Presentation::ObservedBoard &prev,
    const BoardView &cur,
    const SemanticDropSource &actor
) noexcept {
    if (const auto *b = find_actor(prev.actors, actor.id, actor.def_uid)) return b->material_uid;
    if (const auto *a = find_actor(cur.actors, actor.id, actor.def_uid)) return a->material_uid;
    return {};
}

void write_hint_actor(Skb3Writer &w, const SemanticDropSource &a, Uid mat_uid) {
    w.varint(a.id);
    w.write_loc(a.location);
    w.varint(a.def_uid);
    w.varint(mat_uid);
}

} // namespace

InteractionInvalidation Presentation::check_invalidation(const Runtime &world) const noexcept {
    if (!interaction_ || interaction_->invalidated != InteractionInvalidation::none)
        return InteractionInvalidation::none;
    const auto &v = *interaction_;
    const Slot s = world.items().find(v.source.id);
    if (s == kNoSlot || world.item_uid(s) != v.source.def_uid)
        return InteractionInvalidation::unavailable;
    if (world.items().location(s) != v.source.location) return InteractionInvalidation::moved;
    return (v.hold && world.items().hold(s) != v.hold) ? InteractionInvalidation::unavailable
                                                    : InteractionInvalidation::none;
}

Presentation::Delta Presentation::prepare_delta(
    const Runtime &world,
    Identity before_cur,
    Uid before_def,
    Identity base_cursor,
    const serakki::record::Records &records,
    std::span<const std::uint32_t> published,
    std::uint64_t next_seq,
    std::uint64_t steps,
    Uid home_uid
) const {
    Delta delta{};
    delta.steps = steps;
    const auto inv = check_invalidation(world);
    if (inv != InteractionInvalidation::none) delta.invalidation = inv;

    if (watch_ && !subject_.removed && world.items().find(subject_.item_id) == kNoSlot) {
        const serakki::item::state::ItemState *removed = nullptr;
        for (std::uint32_t idx : published) {
            if (const auto *rm = std::get_if<RemoveRecord>(&records.at(idx))) {
                const auto &cap = records.capture(rm->capture);
                if (cap.id == subject_.item_id) removed = &cap;
            }
        }
        if (removed) {
            const auto &location = removed->location;
            const auto &spaces = world.spaces();
            const Slot sp = spaces.find(location.space);
            const Slot succ = sp != kNoSlot ? serakki::board::occupant(spaces[sp], location.x, location.y) : kNoSlot;
            delta.subject = succ != kNoSlot
                                ? DetailSubject{world.items().id(succ), {}, 0}
                                : DetailSubject{removed->id, *removed, next_seq};
        }
    }

    const Identity after_cur = world.current_space();
    const Uid after_def = cur_space_def_uid(world);

    bool initialized = false;
    bool rebuilt = false;
    const NavigationRecord *nav = nullptr;

    // Single pass over published (skipping CounterChangeRecord!) to detect reset/nav AND collect
    // the small set of pre-command IDs / moved items in after_cur.
    auto &needed_old_ids = scratch_old_ids_;
    auto &moved_items = scratch_moved_items_;
    needed_old_ids.clear();
    moved_items.clear();
    const bool want_hints = !reset_ && (observation_ || watch_);

    for (std::uint32_t idx : published) {
        const auto &r = records.at(idx);
        if (std::holds_alternative<CounterChangeRecord>(r)) continue;
        if (const auto *rs = std::get_if<ResetRecord>(&r)) {
            if (rs->space == after_cur) {
                initialized = initialized || rs->initialization;
                rebuilt = rebuilt || !rs->initialization;
            }
        } else if (const auto *nv = std::get_if<NavigationRecord>(&r)) {
            if (!nav) nav = nv;
        } else if (want_hints) {
            if (const auto *ir = std::get_if<InteractionRecord>(&r)) {
                if (ir->space == after_cur && ir->via_move) {
                    if (ir->source <= base_cursor) needed_old_ids.push_back(ir->source);
                    if (ir->target <= base_cursor) needed_old_ids.push_back(ir->target);
                }
            } else if (const auto *pr = std::get_if<PlaceRecord>(&r)) {
                if (pr->location.space == after_cur && pr->origin && pr->origin <= base_cursor)
                    needed_old_ids.push_back(pr->origin);
            } else if (const auto *sr = std::get_if<SpawnRecord>(&r)) {
                if (sr->location.space == after_cur && sr->origin && sr->origin <= base_cursor)
                    needed_old_ids.push_back(sr->origin);
            } else if (const auto *mr = std::get_if<MoveRecord>(&r)) {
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
                const Slot home_sp = world.spaces().find(0, home_uid);
                delta.notice = BoardNotice{
                    next_seq,
                    after_def,
                    nav->destroyed_def,
                    home_sp != kNoSlot && world.spaces()[home_sp].id == after_cur,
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

    // Resolve pre-command locations for needed_old_ids by scanning the command records.
    // Every committed relocation/swap/removal of an existing item leaves a record carrying its
    // exact pre-mutation location; the first such record for each ID IS its pre-command location.
    auto &old_locs = scratch_old_locs_;
    old_locs.clear();
    if (!needed_old_ids.empty()) {
        std::ranges::sort(needed_old_ids);
        needed_old_ids.erase(std::ranges::unique(needed_old_ids).begin(), needed_old_ids.end());
        old_locs.reserve(needed_old_ids.size());
        auto is_needed = [&](Identity id) noexcept {
            return std::ranges::binary_search(needed_old_ids, id);
        };
        auto record_first = [&](Identity id, BoardLocation loc) {
            if (is_needed(id)) (void)old_locs.try_emplace(id, loc);
        };
        const std::size_t record_count = records.size();
        for (std::size_t i = 0; i < record_count && old_locs.size() < needed_old_ids.size(); ++i) {
            const auto &r = records.at(i);
            if (std::holds_alternative<CounterChangeRecord>(r)) continue;
            if (const auto *mr = std::get_if<MoveRecord>(&r)) {
                record_first(mr->item, mr->previous);
            } else if (const auto *pr = std::get_if<PlaceRecord>(&r)) {
                record_first(pr->item, pr->previous);
            } else if (const auto *sw = std::get_if<SwapRecord>(&r)) {
                record_first(sw->source, sw->source_loc);
                record_first(sw->target, sw->target_loc);
            } else if (const auto *rm = std::get_if<RemoveRecord>(&r)) {
                const auto &cap = records.capture(rm->capture);
                record_first(cap.id, cap.location);
            }
        }
        // Any remaining needed ID never moved or retired during this command -> current live loc!
        if (old_locs.size() < needed_old_ids.size()) {
            for (Identity id : needed_old_ids) {
                if (!old_locs.find(id)) {
                    if (const Slot s = world.items().find(id); s != kNoSlot) {
                        old_locs.insert_or_assign(id, world.items().location(s));
                    }
                }
            }
        }
    }
    auto old_loc = [&](Identity id) -> std::optional<BoardLocation> {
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
        std::uint8_t strength_quarters;
        unsigned priority;
    };
    std::array<Cue, 11> cues{};
    std::size_t cue_cnt = 0;
    auto add_cue = [&](
        Sound event, std::uint8_t strength_quarters = AudioFact::kBaseStrengthQuarters, unsigned priority = 2
    ) {
        for (std::size_t i = 0; i < cue_cnt; ++i) {
            auto &cue = cues[i];
            if (cue.event == event) {
                cue.strength_quarters = static_cast<std::uint8_t>(
                    std::min(12, std::max(cue.strength_quarters, strength_quarters) + 1)
                );
                return;
            }
        }
        cues[cue_cnt++] = {event, strength_quarters, priority};
    };

    for (std::uint32_t idx : published) {
        const auto &rec = records.at(idx);
        if (std::holds_alternative<CounterChangeRecord>(rec)) continue;
        std::visit(
            [&](const auto &e) {
                using T = std::decay_t<decltype(e)>;
                if constexpr (std::is_same_v<T, JobRecord>) {
                    if (e.space != after_cur) return;
                    if (e.kind == JobRecord::Kind::started) {
                        if (watch_ && e.owner == watched) push(e.space, ProdStartedFact{e.owner, e.recipe_uid});
                        add_cue(Sound::job_started);
                    } else if (e.kind == JobRecord::Kind::completed) {
                        add_cue(Sound::job_completed, 8, 3);
                    } else {
                        add_cue(Sound::job_aborted, 8, 3);
                    }
                } else if constexpr (std::is_same_v<T, ConsumeRecord>) {
                    if (e.space != after_cur) return;
                    push(e.space, MatConsumedFact{e.source, e.consumer, e.item_uid});
                    add_cue(Sound::item_consumed);
                } else if constexpr (std::is_same_v<T, InteractionRecord>) {
                    if (e.space != after_cur) return;
                    if (e.via_move) {
                        const auto sl = old_loc(e.source);
                        const BoardLocation tl = old_loc(e.target).value_or(e.target_loc);
                        if (sl && tl.space) {
                            push(
                                e.space,
                                MoveContactFact{{e.source, e.source_uid, *sl}, {e.target, e.target_uid, tl}}
                            );
                        }
                    }
                    add_cue(Sound::item_interacted, 8, 3);
                } else if constexpr (std::is_same_v<T, PlaceRecord> || std::is_same_v<T, SpawnRecord>) {
                    if (e.location.space != after_cur) return;
                    const auto ol = e.origin ? old_loc(e.origin) : std::nullopt;
                    push(
                        e.location.space,
                        PlaceOriginFact{
                            {e.item, e.item_uid, e.location},
                            ol ? std::optional{PlaceOriginFact::Origin{e.origin, *ol}} : std::nullopt,
                        }
                    );
                    if constexpr (std::is_same_v<T, SpawnRecord>)
                        add_cue(Sound::item_spawned);
                    else if (!was_moved(e.item))
                        add_cue(Sound::item_placed);
                } else if constexpr (std::is_same_v<T, MoveRecord>) {
                    if (e.location.space == after_cur) add_cue(Sound::item_moved);
                } else if constexpr (std::is_same_v<T, SwapRecord>) {
                    if (e.source_loc.space == after_cur) add_cue(Sound::item_swapped);
                } else if constexpr (std::is_same_v<T, DisappearRecord>) {
                    if (e.location.space == after_cur)
                        add_cue(Sound::item_disappeared, AudioFact::kBaseStrengthQuarters, 3);
                } else if constexpr (std::is_same_v<T, NavigationRecord>) {
                    add_cue(Sound::space_changed, AudioFact::kBaseStrengthQuarters, 1);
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
        push(after_cur, AudioFact{cues[order[i]].event, cues[order[i]].strength_quarters});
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

void Presentation::write_detail_context(Skb3Writer &w) const {
    w.opt_varint(watch_);
    w.opt_varint((watch_ && !subject_.removed) ? std::optional{subject_.item_id} : std::nullopt);
}

void Presentation::write_projection(
    Skb3Writer &w,
    ProjectionService &proj,
    Runtime &world,
    const ObservedBoard *prev,
    bool simple_mode
) {
    const Identity space = world.current_space();
    const auto board = observation_ ? std::optional{proj.build_board(world, space)} : std::nullopt;

    w.bool_val(board.has_value());
    if (board) ProjectionService::write_board(w, *board, epoch_, notice_);

    w.bool_val(watch_.has_value());
    if (watch_) proj.write_detail(w, world, *watch_, subject_);

    if (interaction_)
        proj.write_interaction(w, world, *interaction_, simple_mode);
    else
        w.bool_val(false);

    auto on_board = [&](Identity id) noexcept {
        const Slot s = world.items().find(id);
        return s != kNoSlot && world.items().location(s).space == space;
    };

    struct EmittedHint {
        const Fact *fact = nullptr;
        Uid mat_a = 0;
        Uid mat_b = 0;
        bool show_origin = false;
    };
    std::vector<EmittedHint> emitted;

    if (!reset_) {
        emitted.reserve(facts_.size());
        for (const auto &fact : facts_) {
            if (board) {
                if (!prev || prev->epoch != epoch_ || fact.space != space) continue;
            } else {
                const auto *ps = std::get_if<ProdStartedFact>(&fact.payload);
                if (!ps || !watch_ || subject_.removed || ps->owner != subject_.item_id) continue;
            }
            std::visit(
                [&](const auto &v) {
                    using T = std::decay_t<decltype(v)>;
                    if constexpr (std::is_same_v<T, ProdStartedFact> || std::is_same_v<T, AudioFact>) {
                        emitted.push_back({&fact, 0, 0, false});
                    } else if constexpr (std::is_same_v<T, MatConsumedFact>) {
                        if (prev->space != space || !find_actor(prev->actors, v.source, v.item_uid) ||
                            on_board(v.source) || !on_board(v.owner))
                            return;
                        emitted.push_back({&fact, 0, 0, false});
                    } else if constexpr (std::is_same_v<T, MoveContactFact>) {
                        const auto sm = find_material(*prev, *board, v.source);
                        const auto tm = find_material(*prev, *board, v.target);
                        if (!sm || !tm) return;
                        emitted.push_back({&fact, *sm, *tm, false});
                    } else if constexpr (std::is_same_v<T, PlaceOriginFact>) {
                        const auto *vis = find_actor(board->actors, v.item.id, v.item.def_uid);
                        if (!vis || vis->pos != v.item.location) return;
                        const bool show_orig =
                            v.origin && v.origin->location.space == space &&
                            (std::ranges::any_of(prev->actors, [&](const ObservedActor &a) {
                                 return a.id == v.origin->item;
                             }) ||
                             on_board(v.origin->item));
                        emitted.push_back({&fact, vis->material_uid, 0, show_orig});
                    }
                },
                fact.payload
            );
        }
    }

    w.varint(emitted.size());
    for (const auto &h : emitted) {
        const Fact &fact = *h.fact;
        std::visit(
            [&](const auto &v) {
                using T = std::decay_t<decltype(v)>;
                if constexpr (std::is_same_v<T, ProdStartedFact>) {
                    w.u8(0);
                    w.varint(fact.sequence);
                    w.varint(fact.space);
                    w.varint(v.owner);
                    w.varint(v.recipe);
                } else if constexpr (std::is_same_v<T, AudioFact>) {
                    w.u8(1);
                    w.varint(fact.sequence);
                    w.varint(fact.space);
                    w.u8(static_cast<std::uint8_t>(v.event));
                    w.u8(v.strength_quarters);
                } else if constexpr (std::is_same_v<T, MatConsumedFact>) {
                    w.u8(2);
                    w.varint(fact.sequence);
                    w.varint(fact.space);
                    w.varint(v.source);
                    w.varint(v.owner);
                } else if constexpr (std::is_same_v<T, MoveContactFact>) {
                    w.u8(3);
                    w.varint(fact.sequence);
                    w.varint(fact.space);
                    write_hint_actor(w, v.source, h.mat_a);
                    write_hint_actor(w, v.target, h.mat_b);
                } else if constexpr (std::is_same_v<T, PlaceOriginFact>) {
                    w.u8(4);
                    w.varint(fact.sequence);
                    w.varint(fact.space);
                    write_hint_actor(w, v.item, h.mat_a);
                    w.bool_val(h.show_origin);
                    if (h.show_origin) {
                        w.varint(v.origin->item);
                        w.write_loc(v.origin->location);
                    }
                }
            },
            fact.payload
        );
    }
}

} // namespace neon
