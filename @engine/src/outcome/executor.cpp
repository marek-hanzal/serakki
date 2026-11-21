// long-file: 488 lines; sequential Outcome executor for all 12 Outcome kinds with fast direct-counter bypass.
#include "outcome/executor.hpp"

#include "error/failure.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "outcome/planner.hpp"
#include "production/production.hpp"
#include "item-state/schema/item_state.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <stdexcept>
#include <type_traits>
#include <expected>
#include <optional>
#include <span>
#include <string>
#include <utility>
#include <variant>

namespace serakki::random {
class RandomService;
}

namespace neon {

using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::grid::Position;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

OutcomeRefusal held_err(Identity id) {
    return {HeldRefusal{id}, "The Item is held by an interaction."};
}

OutcomeRefusal space_err(Identity sp, Uid uid, const char *msg) {
    return {SpaceRefusal{sp, uid}, msg};
}

OutcomeRefusal dest_err(DestFailReason r, const char *msg) {
    return {DestRefusal{r}, msg};
}

bool contains_owner_in_ancestry(const World &world, Identity owner_id, Slot dest_space_slot) {
    Slot cur = dest_space_slot;
    std::uint32_t steps = 0;
    while (cur != kNoSlot && world.space(cur).owner_id != 0) {
        if (++steps > world.space_count()) throw std::logic_error("Inventory containment cycle.");
        const Identity o = world.space(cur).owner_id;
        if (o == owner_id) return true;
        const Slot parent_item = world.find_item(o);
        if (parent_item == kNoSlot) throw std::logic_error("Inventory owner missing.");
        cur = world.item_space_slot(parent_item);
    }
    return false;
}

void emit_retire(ReceiptArena &receipts, RetireReport &&rep, Identity root_job_owner) {
    if (root_job_owner != 0) {
        for (const auto &ab : rep.aborted_jobs) {
            if (ab.owner_id == root_job_owner) {
                receipts.append(
                    WorkReceipt{WorkEventKind::owner_removed, ab.space, ab.job_id, ab.owner_id, ab.owner_uid, ab.recipe_uid}
                );
            }
        }
    }
    if (rep.evacuated_from) {
        receipts.append(NavReceipt{rep.evacuated_from, rep.evacuated_to, rep.evacuated_def});
    }
    for (auto &ci : rep.items) {
        const auto cap = receipts.store_capture(std::move(ci));
        receipts.append(RemoveReceipt{cap});
    }
}

} // namespace

OutcomeStatus OutcomeExecutor::attempt(
    World &world,
    ReceiptArena &receipts,
    std::uint32_t program_idx,
    const OutcomeFrame &frame,
    RandomService &random
) {
    const auto &prog = cfg_.outcome(program_idx);
    if (prog.fast_direct_counters && frame.eval.self_slot != kNoSlot &&
        frame.eval.self_mark == world.undo_mark() && frame.eval.subject_id != 0 &&
        world.item_id(frame.eval.self_slot) == frame.eval.subject_id) {
        const Slot s = frame.eval.self_slot;
        if (world.item_hold(s) != 0) return std::unexpected(held_err(frame.eval.subject_id));
        const Uid suid = cfg_.item(world.item_def(s)).uid;
        const auto &cb = cfg_.choices(*prog.choices)[0];
        for (const auto &ef : cfg_.effects(*cb.entries)) {
            const auto &ce = std::get<CounterEff>(ef.body);
            if (const auto res = world.apply_counter_delta(s, ce.counter->idx, *ce.delta)) {
                if (res->first != res->second) {
                    receipts.append(
                        CounterReceiptEv{frame.eval.subject_id, suid, ce.counter->uid, res->first, res->second}
                    );
                }
            }
        }
        return {};
    }

    planner_.prepare(program_idx, frame, random, attempt_plan_);
    if (attempt_plan_.empty()) return {};

    // Fast path for pure direct-counter sequences (no rollback needed if unheld).
    if (attempt_plan_.fast_counters) {
        if (world.find_space(attempt_plan_.origin.space) == kNoSlot) return {};
        const Slot s = world.find_item(attempt_plan_.origin_item);
        if (s == kNoSlot || world.item_def(s) != attempt_plan_.owner_def.idx) return {};
        if (world.item_hold(s) != 0) return std::unexpected(held_err(attempt_plan_.origin_item));
        for (const auto &ef : attempt_plan_.effects) {
            const auto &sc = std::get<SelectedCounter>(ef);
            if (const auto res = world.apply_counter_delta(s, sc.counter.idx, sc.delta)) {
                if (res->first != res->second) {
                    receipts.append(CounterReceiptEv{sc.owner_id, sc.owner_uid, sc.counter.uid, res->first, res->second});
                }
            }
        }
        return {};
    }

    const auto rmark = receipts.mark();
    World::Savepoint sp(world);
    try {
        auto st = apply(world, receipts, attempt_plan_, random);
        if (st)
            sp.commit();
        else
            receipts.truncate(rmark);
        return st;
    } catch (...) {
        receipts.truncate(rmark);
        throw;
    }
}

OutcomeStatus OutcomeExecutor::apply(
    World &world,
    ReceiptArena &receipts,
    const SelectedPlan &plan,
    RandomService &random
) {
    std::uint16_t moves = kMoveAllowance;
    return apply_with_allowance(world, receipts, plan, random, moves);
}

OutcomeStatus OutcomeExecutor::apply_with_allowance(
    World &world,
    ReceiptArena &receipts,
    const SelectedPlan &plan,
    RandomService &random,
    std::uint16_t &remaining_moves
) {
    if (plan.empty()) return {};
    const Slot origin_slot = world.find_space(plan.origin.space);
    if (origin_slot == kNoSlot) return {};
    const Uid home_uid = cfg_.start().current_space.uid;
    std::optional<ReplaceReceipt> last_replace;

    auto init_space_for = [&](DefRef sp_ref, Identity owner_id) -> std::expected<Slot, OutcomeRefusal> {
        if (!sp_ref.found())
            return std::unexpected(space_err(0, sp_ref.uid, "Space definition is missing."));
        if (owner_id != 0) {
            const Slot owner_slot = world.find_item(owner_id);
            if (owner_slot == kNoSlot) return kNoSlot;
            const Slot existing = world.find_space_addr(owner_id, sp_ref.uid);
            if (existing != kNoSlot) return existing;
            if (world.item_hold(owner_slot) != 0) return std::unexpected(held_err(owner_id));
            return world.ensure_inventory_space(owner_id, sp_ref.idx, &receipts);
        }
        return world.ensure_global_space(sp_ref.idx, &receipts);
    };

    for (const auto &effect : plan.effects) {
        // Retired Space slots stay reserved until the enclosing transaction settles.
        if (!world.space(origin_slot).alive) break;
        OutcomeStatus step_status = std::visit(
            [&](const auto &e) -> OutcomeStatus {
                using T = std::decay_t<decltype(e)>;

                if constexpr (std::is_same_v<T, SelectedCounter>) {
                    const Slot s = world.find_item(e.owner_id);
                    if (s == kNoSlot || world.item_def(s) != plan.owner_def.idx) return {};
                    if (world.item_hold(s) != 0) return std::unexpected(held_err(e.owner_id));
                    if (const auto res = world.apply_counter_delta(s, e.counter.idx, e.delta)) {
                        if (res->first != res->second) {
                            receipts.append(
                                CounterReceiptEv{e.owner_id, e.owner_uid, e.counter.uid, res->first, res->second}
                            );
                        }
                    }
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedTransfer>) {
                    if (!last_replace || last_replace->source_id != e.owner_id) return {};
                    const Slot succ = world.find_item(last_replace->successor_id);
                    if (succ == kNoSlot) return {};
                    if (world.item_hold(succ) != 0) return std::unexpected(held_err(last_replace->successor_id));
                    const ItemCounterEntry *found = nullptr;
                    for (const auto &c : last_replace->source_counters) {
                        if (c.idx == e.counter.idx) {
                            found = &c;
                            break;
                        }
                    }
                    if (!found) return {};
                    world.set_or_add_counter(succ, e.counter.uid, e.counter.idx, found->state);
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedClock>) {
                    world.set_time(e.time);
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedAtmo>) {
                    if (world.find_space(e.space) == kNoSlot) return {};
                    world.select_atmosphere(e.space, e.atmo_uid, e.duration_ms);
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedPlaylist>) {
                    if (!e.playlist.found()) {
                        throw Failure(
                            WireErrorCode::invalid_runtime,
                            "Playlist Outcome references an unknown playlist."
                        );
                    }
                    world.set_playlist(e.playlist.uid);
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedRemove>) {
                    const Slot s = world.find_item(e.owner_id);
                    if (s == kNoSlot || world.item_def(s) != plan.owner_def.idx) return {};
                    if (world.item_hold(s) != 0) return std::unexpected(held_err(e.owner_id));
                    const BoardLocation loc = world.item_loc(s);
                    const Uid uid = world.item_uid(s);
                    auto rep = world.retire_item_tree(s, home_uid);
                    emit_retire(receipts, std::move(rep), e.owner_id);
                    receipts.append(DisappearReceipt{e.owner_id, uid, loc, 0, true});
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedReplace>) {
                    const Slot s = world.find_item(e.owner_id);
                    if (s == kNoSlot || world.item_def(s) != plan.owner_def.idx) return {};
                    if (world.item_hold(s) != 0) return std::unexpected(held_err(e.owner_id));
                    const BoardLocation loc = world.item_loc(s);
                    const Slot sp_slot = world.item_space_slot(s);
                    const Uid old_uid = world.item_uid(s);
                    std::vector<ItemCounterEntry> saved_counters(
                        world.item_counters(s).begin(), world.item_counters(s).end()
                    );
                    auto rep = world.retire_item_tree(s, home_uid);
                    const Slot succ = world.spawn_item(e.next_item.idx, sp_slot, loc.x, loc.y);
                    const Identity succ_id = world.item_id(succ);
                    emit_retire(receipts, std::move(rep), e.owner_id);
                    receipts.append(DisappearReceipt{e.owner_id, old_uid, loc, succ_id, true});
                    receipts.append(SpawnReceipt{succ_id, e.next_item.uid, e.owner_id, loc});
                    last_replace = ReplaceReceipt{e.owner_id, succ_id, std::move(saved_counters)};
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedSpaceNav>) {
                    Slot dst_slot = kNoSlot;
                    switch (e.dest.kind) {
                    case DestKind::previous:
                        if (e.dest.captured_space == 0) return {}; // No history -> valid no-op!
                        dst_slot = world.find_space(e.dest.captured_space);
                        if (dst_slot == kNoSlot) return {};
                        break;
                    case DestKind::global: {
                        auto r = init_space_for(e.dest.space, 0);
                        if (!r) return std::unexpected(r.error());
                        dst_slot = *r;
                        break;
                    }
                    case DestKind::inventory: {
                        auto r = init_space_for(e.dest.space, e.dest.owner_id);
                        if (!r) return std::unexpected(r.error());
                        dst_slot = *r;
                        if (dst_slot == kNoSlot) return {};
                        break;
                    }
                    case DestKind::parent:
                        return {};
                    }
                    if (dst_slot != kNoSlot) {
                        const Identity prev = world.current_space();
                        const Identity next = world.space(dst_slot).id;
                        if (prev != next) {
                            world.set_current_space(next);
                            receipts.append(NavReceipt{prev, next, 0});
                        }
                    }
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedSpaceReset>) {
                    if (!e.new_def.found()) {
                        return std::unexpected(space_err(0, e.new_def.uid, "Reset Space definition is missing."));
                    }
                    Slot tgt_slot = kNoSlot;
                    if (e.target_global_def.uid != 0) {
                        if (!e.target_global_def.found()) {
                            return std::unexpected(
                                space_err(0, e.target_global_def.uid, "Reset target Space definition is missing.")
                            );
                        }
                        tgt_slot = world.find_space_addr(0, e.target_global_def.uid);
                        if (tgt_slot == kNoSlot) {
                            return std::unexpected(
                                space_err(0, e.target_global_def.uid, "Reset target Space is not initialized.")
                            );
                        }
                    } else {
                        tgt_slot = world.find_space(e.target_space_id);
                        if (tgt_slot == kNoSlot) return {}; // Origin inventory already destroyed -> skip
                    }
                    world.reset_space(tgt_slot, e.new_def.idx, receipts, home_uid);
                    return {};
                } else if constexpr (std::is_same_v<T, SelectedMove>) {
                    return move_.execute_move(world, receipts, e, plan.pop_mark, random, remaining_moves, *this);
                } else if constexpr (std::is_same_v<T, SelectedOrder>) {
                    if (e.is_self) {
                        const Slot s = world.find_item(e.self_id);
                        if (s == kNoSlot || world.item_def(s) != plan.owner_def.idx) return {};
                        const DefIdx ridx = cfg_.find_recipe(world.item_def(s), e.recipe_uid);
                        if (ridx == kNoDef)
                            throw Failure(WireErrorCode::order_reference, "Order recipe missing.");
                        EvalFrame ef{
                            world, plan.pop_mark, plan.self_mark, plan.ctx_mark, s, e.self_id, plan.origin,
                            {cfg_.item(world.item_def(s)).uid, world.item_def(s)},
                        };
                        auto st = prod_.start(world, receipts, s, ridx, ef);
                        if (!st) return std::unexpected(OutcomeRefusal{OrderRefusal{}, "order-unavailable"});
                        return {};
                    }
                    for (std::uint32_t i = 0; i < e.cand_count; ++i) {
                        const auto &cand = plan.order_candidates[e.cand_begin + i];
                        const Slot live = world.find_item(cand.id);
                        if (live == kNoSlot || world.item_def(live) != cand.def_idx) continue;
                        const DefIdx ridx = cfg_.find_recipe(cand.def_idx, e.recipe_uid);
                        if (ridx == kNoDef) continue;
                        EvalFrame ef{
                            world, plan.pop_mark, plan.pop_mark, plan.pop_mark, kNoSlot, cand.id, cand.loc,
                            {cfg_.item(cand.def_idx).uid, cand.def_idx},
                        };
                        auto st = prod_.start(world, receipts, live, ridx, ef);
                        if (st) return {};
                    }
                    return std::unexpected(OutcomeRefusal{OrderRefusal{}, "order-unavailable"});
                } else if constexpr (std::is_same_v<T, SelectedItemDrop>) {
                    Slot self_slot = kNoSlot;
                    if (e.is_self) {
                        self_slot = world.find_item(e.self_id);
                        if (self_slot == kNoSlot || world.item_def(self_slot) != plan.owner_def.idx)
                            return {};
                        if (world.item_hold(self_slot) != 0) return std::unexpected(held_err(e.self_id));
                    } else if (e.dest && e.dest->kind == DestKind::inventory && e.dest->owner_is_self &&
                               world.find_item(e.dest->owner_id) == kNoSlot) {
                        return {};
                    }

                    // Resolve destination space & anchor.
                    Slot dst_slot = kNoSlot;
                    Position anchor = e.anchor;
                    const bool is_dest_err = e.dest.has_value();

                    if (e.target) {
                        auto r = init_space_for(e.target->space, 0);
                        if (!r) return std::unexpected(r.error());
                        dst_slot = *r;
                        anchor = {e.target->x, e.target->y};
                    } else if (!e.dest) {
                        dst_slot = world.find_space(e.anchor.space);
                        if (dst_slot == kNoSlot) return {}; // Destroyed inventory anchor -> skip
                    } else {
                        const auto &d = *e.dest;
                        switch (d.kind) {
                        case DestKind::parent: {
                            const Slot orig_sp = world.find_space(d.captured_space);
                            const Slot owner_slot =
                                (orig_sp != kNoSlot && world.space(orig_sp).owner_id != 0)
                                    ? world.find_item(world.space(orig_sp).owner_id)
                                    : kNoSlot;
                            if (owner_slot == kNoSlot) {
                                return std::unexpected(dest_err(DestFailReason::missing_owner, "missing-owner"));
                            }
                            const BoardLocation oloc = world.item_loc(owner_slot);
                            dst_slot = world.item_space_slot(owner_slot);
                            anchor = oloc;
                            break;
                        }
                        case DestKind::previous: {
                            if (d.captured_space == 0) {
                                return std::unexpected(dest_err(DestFailReason::missing_previous, "missing-previous"));
                            }
                            dst_slot = world.find_space(d.captured_space);
                            if (dst_slot == kNoSlot) {
                                return std::unexpected(dest_err(DestFailReason::missing_previous, "missing-previous"));
                            }
                            const auto &sdef = cfg_.space(world.space(dst_slot).active_def);
                            anchor = {sdef.width / 2U, sdef.height / 2U};
                            break;
                        }
                        case DestKind::global: {
                            auto r = init_space_for(d.space, 0);
                            if (!r) return std::unexpected(r.error());
                            dst_slot = *r;
                            const auto &sdef = cfg_.space(world.space(dst_slot).active_def);
                            anchor = {sdef.width / 2U, sdef.height / 2U};
                            break;
                        }
                        case DestKind::inventory: {
                            if (world.find_item(d.owner_id) == kNoSlot) {
                                return std::unexpected(dest_err(DestFailReason::missing_owner, "missing-owner"));
                            }
                            auto r = init_space_for(d.space, d.owner_id);
                            if (!r) return std::unexpected(r.error());
                            dst_slot = *r;
                            if (dst_slot == kNoSlot) {
                                return std::unexpected(dest_err(DestFailReason::missing_owner, "missing-owner"));
                            }
                            const auto &sdef = cfg_.space(world.space(dst_slot).active_def);
                            anchor = {sdef.width / 2U, sdef.height / 2U};
                            break;
                        }
                        }
                    }

                    if (!e.is_self && !e.item.found()) {
                        throw Failure(
                            WireErrorCode::item_not_found,
                            {{FailureField::item_uid, e.item.uid}},
                            "Drop Item definition is missing."
                        );
                    }

                    if (e.is_self && contains_owner_in_ancestry(world, e.self_id, dst_slot)) {
                        return std::unexpected(dest_err(DestFailReason::self_inventory, "self-inventory"));
                    }

                    auto cells = place_.plan_cells(
                        world, dst_slot, anchor, e.placement, e.quantity,
                        e.is_self ? self_slot : kNoSlot, random, is_dest_err
                    );
                    if (!cells) return std::unexpected(cells.error());

                    const Identity dst_sp_id = world.space(dst_slot).id;
                    if (e.is_self) {
                        const Position pt = (*cells)[0];
                        const BoardLocation prev_loc = world.item_loc(self_slot);
                        const BoardLocation next_loc{pt, dst_sp_id};
                        const Uid uid = world.item_uid(self_slot);
                        if (prev_loc == next_loc) {
                            (void)world.revise_item(self_slot);
                        } else {
                            world.relocate_item(self_slot, dst_slot, pt.x, pt.y, true);
                        }
                        receipts.append(PlaceReceipt{e.self_id, uid, prev_loc, next_loc, e.self_id});
                    } else {
                        for (const Position pt : *cells) {
                            const Slot spawned = world.spawn_item(e.item.idx, dst_slot, pt.x, pt.y);
                            receipts.append(
                                SpawnReceipt{world.item_id(spawned), e.item.uid, e.origin_item, {pt, dst_sp_id}}
                            );
                        }
                    }
                    return {};
                }
            },
            effect
        );
        if (!step_status) return step_status;
    }

    return {};
}

} // namespace neon
