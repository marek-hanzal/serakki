// long-file: 410 lines; evaluates one compiled Condition against its pinned snapshots and selects the blocking witness.
#include "condition/condition.hpp"
#include "board/fn/matches.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/service/rewind_guard.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter/fn/has.hpp"
#include "counter/fn/value.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "population/fn/board.hpp"
#include "population/fn/world.hpp"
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
#include <stdexcept>
#include <utility>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <variant>
#include <vector>

namespace neon {

using serakki::runtime::Runtime;
using serakki::runtime::undo::RewindGuard;

using BoardLocation = serakki::board::location::Location;
using serakki::uid::Uid;
using serakki::slot::Slot;

namespace {

[[noreturn]] void reject_cond(
    Uid cond_uid,
    Uid author_uid,
    const char *reason,
    RuleWitness witness = {},
    Uid counter_uid = 0
) {
    std::vector<FailureRef> refs{
        {FailureField::definitions_uid, author_uid},
        {FailureField::condition_uid, cond_uid},
    };
    if (witness.group_uid) refs.emplace_back(FailureField::ruleset_uid, witness.group_uid);
    if (witness.rule_index != kNoDef) refs.emplace_back(FailureField::rule_index, witness.rule_index);
    refs.emplace_back(FailureField::reason, reason);
    if (counter_uid) refs.emplace_back(FailureField::counter_uid, counter_uid);
    throw Failure(WireErrorCode::condition_evaluation, std::move(refs), "Condition evaluation failed.");
}

bool eval_pattern(
    const PatternOp &pat,
    const BoardLocation &origin,
    Slot sp_slot,
    const Runtime &w,
    const Config &cfg
) noexcept {
    if (pat.occupancy_only) {
        std::uint16_t win = 0;
        if (sp_slot != kNoSlot) {
            const auto &sp = w.spaces()[sp_slot];
            for (int dy = -1; dy <= 1; ++dy) {
                const int y = static_cast<int>(origin.y) + dy;
                if (y < 0 || y >= static_cast<int>(sp.height)) continue;
                const std::uint64_t row = sp.occupied_rows[y];
                const std::uint64_t nearby = origin.x == 0 ? (row << 1U) : (row >> (origin.x - 1U));
                win |= static_cast<std::uint16_t>((nearby & 7ULL) << static_cast<unsigned>((dy + 1) * 3));
            }
        }
        return (win & pat.occ_req_mask) == pat.occ_req_mask && (win & pat.occ_empty_mask) == 0;
    }
    for (const auto &cell : cfg.pattern_cells(pat.cells)) {
        const std::int64_t x = static_cast<std::int64_t>(origin.x) + cell.dx;
        const std::int64_t y = static_cast<std::int64_t>(origin.y) + cell.dy;
        const bool hit = (sp_slot != kNoSlot && x >= 0 && y >= 0) &&
                         serakki::board::matches(
                             w.spaces()[sp_slot], w.config(),
                             static_cast<std::uint64_t>(x),
                             static_cast<std::uint64_t>(y),
                             cell.expect_empty ? Selector{} : cell.selector
                         );
        if (cell.expect_empty ? hit : !hit) return false;
    }
    return true;
}

bool eval_atmo_phase(
    const AtmoPhaseOp &op,
    Slot sp_slot,
    const Runtime &ctx_w,
    Clock pop_clock,
    const Config &cfg
) noexcept {
    if (sp_slot == kNoSlot) return false;
    if (ctx_w.effective_atmosphere(sp_slot).uid != op.atmosphere.uid) return false;
    if (op.phase.uid == 0) return true;
    const auto &phases = cfg.atmosphere(op.atmosphere.idx).phases;
    const std::uint32_t now = pop_clock.milliseconds;
    DefIdx matched = static_cast<DefIdx>(phases.size() - 1);
    for (std::size_t i = phases.size(); i-- > 0;) {
        if (phases[i].time.milliseconds <= now) {
            matched = static_cast<DefIdx>(i);
            break;
        }
    }
    return matched == op.phase.idx;
}

} // namespace

ConditionEvaluator::ConditionEvaluator(const Config &cfg) : cfg_(cfg) {
    std::uint32_t max_d = 0;
    for (const auto &it : cfg.items()) {
        for (DefIdx cidx : it.conditions) {
            max_d = std::max(max_d, cfg.condition(cidx).stack_depth);
        }
    }
    groups_.reserve(max_d);
}

ConditionResult ConditionEvaluator::evaluate(DefRef cond, const EvalFrame &frame, bool explain) {
    const CondProgram *prog =
        cond.found() ? &cfg_.condition(cond.idx) : nullptr;
    if (prog && (prog->owner_item != frame.author.idx || prog->uid != cond.uid)) prog = nullptr;
    return execute(prog, cond.uid, frame, explain);
}

ConditionResult ConditionEvaluator::evaluate_uid(Uid uid, const EvalFrame &frame, bool explain) {
    const DefIdx idx = frame.author.found() ? cfg_.find_condition(frame.author.idx, uid) : kNoDef;
    return execute(idx != kNoDef ? &cfg_.condition(idx) : nullptr, uid, frame, explain);
}

ConditionResult ConditionEvaluator::evaluate_bound(DefIdx condition_idx, const EvalFrame &frame, bool explain) {
    const auto &program = cfg_.condition(condition_idx);
    return execute(&program, program.uid, frame, explain);
}

ConditionResult ConditionEvaluator::execute(
    const CondProgram *prog,
    Uid uid,
    const EvalFrame &frame,
    bool explain
) {
    Runtime &w = frame.world;
    const auto &items = w.items();
    const auto &spaces = w.spaces();
    const bool same_snap = (frame.pop_mark == frame.ctx_mark && frame.ctx_mark == frame.self_mark);

    // Helper: read at a specific undo mark (zero-cost when already at that mark).
    auto with_mark = [&](serakki::runtime::undo::Mark mark, auto &&fn) -> decltype(auto) {
        RewindGuard guard(w, mark);
        return fn();
    };

    // Fast path: when all snapshots agree (99.9% of calls), hold ONE guard across the whole eval!
    RewindGuard outer_guard(w, same_snap ? frame.pop_mark : w.undo_mark());

    Slot self_slot = frame.self_slot;
    serakki::runtime::undo::Mark self_mark = frame.self_mark;

    if (self_slot != kNoSlot) {
        const serakki::identity::Identity id = same_snap ? w.items().id(self_slot)
                                      : with_mark(self_mark, [&] { return w.items().id(self_slot); });
        if (id == 0 || id != frame.subject_id) reject_cond(uid, frame.author.uid, "invalid-subject");
    }
    if (!frame.author.found()) {
        throw Failure(
            WireErrorCode::item_not_found,
            {{FailureField::item_uid, frame.author.uid}},
            "Condition Item definition is missing."
        );
    }
    if (!prog) reject_cond(uid, frame.author.uid, "missing-condition");

    const auto code = cfg_.cond_code(prog->code);
    auto instr_at = [&](std::uint32_t addr) -> const CondInstr & {
        return code[addr - prog->code.begin];
    };

    /* Resolve the live context required by the admitted rules. */
    bool origin_checked = false;
    bool origin_sp_resolved = false;
    Slot cached_origin_sp = kNoSlot;
    auto resolve_origin_sp = [&]() noexcept -> Slot {
        if (!origin_sp_resolved) {
            origin_sp_resolved = true;
            if (frame.origin) {
                if (self_slot != kNoSlot && w.items().location(self_slot).space == frame.origin->space) {
                    cached_origin_sp = w.items().space_slot(self_slot);
                } else {
                    cached_origin_sp = spaces.find(frame.origin->space);
                }
            }
        }
        return cached_origin_sp;
    };
    for (const auto &probe : cfg_.cond_probes(prog->probes)) {
        const RuleWitness witness{probe.group_uid, probe.rule_index};
        if (probe.kind == ProbeKind::origin) {
            if (origin_checked) continue;
            if (!frame.origin) reject_cond(uid, frame.author.uid, "missing-origin", witness);
            auto check_origin = [&] {
                const Slot sp = same_snap ? resolve_origin_sp() : spaces.find(frame.origin->space);
                if (sp == kNoSlot) {
                    std::vector<FailureRef> refs;
                    if (frame.origin->space) refs.emplace_back(FailureField::space, frame.origin->space);
                    throw Failure(WireErrorCode::space_not_found, std::move(refs), "Condition origin Space is missing.");
                }
                const auto &sdef = cfg_.space(spaces[sp].active_def);
                if (!sdef.contains(frame.origin->x, frame.origin->y))
                    reject_cond(uid, frame.author.uid, "invalid-origin", witness);
            };
            if (same_snap)
                check_origin();
            else
                with_mark(frame.ctx_mark, check_origin);
            origin_checked = true;
        } else { // ProbeKind::counter
            if (self_slot == kNoSlot && frame.subject_id != 0) {
                if (same_snap) {
                    self_slot = w.items().find(frame.subject_id);
                    self_mark = frame.pop_mark;
                } else {
                    self_slot = with_mark(frame.pop_mark, [&] { return w.items().find(frame.subject_id); });
                    self_mark = frame.pop_mark;
                    if (self_slot == kNoSlot) {
                        self_slot = with_mark(frame.ctx_mark, [&] { return w.items().find(frame.subject_id); });
                        self_mark = frame.ctx_mark;
                    }
                }
            }
            if (self_slot == kNoSlot)
                reject_cond(uid, frame.author.uid, "missing-subject", witness, probe.counter_uid);
        }
    }

    // 2. Counter numeric prerequisites: fast 1-instruction bitmask check when !explain & all < 64!
    if (prog->prereqs.count > 0) {
        auto check_prereqs = [&]() -> std::uint32_t {
            if (!explain && prog->prereq_all_under64) {
                if ((items.counter_mask(self_slot) & prog->prereq_mask64) == prog->prereq_mask64)
                    return kNoDef;
            }
            std::uint32_t missing_instr = kNoDef;
            for (const auto &pr : cfg_.cond_prereqs(prog->prereqs)) {
                if (serakki::counter::has(items, self_slot, pr.counter.idx)) continue;
                if (missing_instr == kNoDef) missing_instr = pr.instr;
                if (!explain || instr_at(pr.instr).has_hint) {
                    missing_instr = pr.instr;
                    break;
                }
            }
            return missing_instr;
        };
        const std::uint32_t unavail =
            same_snap ? check_prereqs() : with_mark(self_mark, check_prereqs);
        if (unavail != kNoDef) {
            const auto &ins = instr_at(unavail);
            return {false, uid, {ins.group_uid, ins.rule_index}, explain && ins.has_hint};
        }
    }

    // 3. Evaluate compiled flat boolean tree.
    const Clock pop_clock = same_snap ? w.time() : with_mark(frame.pop_mark, [&] { return w.time(); });

    auto eval_prim = [&](const CondInstr &ins) -> bool {
        const auto &op = cfg_.cond_operand(ins.operand);
        switch (ins.op) {
        case CondOp::has_counter: {
            const auto &hc = std::get<HasCounterOp>(op);
            return same_snap
                ? serakki::counter::has(items, self_slot, hc.counter.idx)
                : with_mark(self_mark, [&] { return serakki::counter::has(items, self_slot, hc.counter.idx); });
        }
        case CondOp::counter_range: {
            const auto &cr = std::get<CounterRangeOp>(op);
            const auto val = same_snap
                ? serakki::counter::value(items, self_slot, cr.counter.idx)
                : with_mark(self_mark, [&] { return serakki::counter::value(items, self_slot, cr.counter.idx); });
            const std::int32_t u = val->units;
            if (cr.min_v && (cr.min_inc ? u < cr.min_v->units : u <= cr.min_v->units)) return false;
            if (cr.max_v && (cr.max_inc ? u > cr.max_v->units : u >= cr.max_v->units)) return false;
            return true;
        }
        case CondOp::clock_range: {
            const auto &cl = std::get<ClockRangeOp>(op);
            const std::uint32_t now = pop_clock.milliseconds;
            return cl.from.milliseconds <= cl.until.milliseconds
                       ? (now >= cl.from.milliseconds && now < cl.until.milliseconds)
                       : (now >= cl.from.milliseconds || now < cl.until.milliseconds);
        }
        case CondOp::pop_range: {
            const auto &range = std::get<PopRangeOp>(op);
            if (!range.max_c && range.min_c.value_or(0) == 0) return true;
            const std::uint64_t stop_at = range.max_c ? (*range.max_c + 1) : range.min_c.value_or(0);
            const BoardLocation origin = frame.origin.value_or(BoardLocation{});
            const auto read_population = [&]() -> std::uint64_t {
                if (range.query.reach == Reach::world) {
                    return serakki::population::world(w.population(), items.count(), range.query.selector);
                }
                const Slot space_slot = same_snap ? resolve_origin_sp() : spaces.find(origin.space);
                if (space_slot == kNoSlot) return 0;
                return serakki::population::board(
                    spaces[space_slot], w.config(), range.query, {origin.x, origin.y}, stop_at
                );
            };
            const std::uint64_t count = same_snap ? read_population() : with_mark(frame.pop_mark, read_population);
            return (!range.min_c || count >= *range.min_c) && (!range.max_c || count <= *range.max_c);
        }
        case CondOp::pattern: {
            const auto &pat = std::get<PatternOp>(op);
            return same_snap ? eval_pattern(pat, *frame.origin, resolve_origin_sp(), w, cfg_)
                             : with_mark(frame.pop_mark, [&] {
                                   return eval_pattern(
                                       pat, *frame.origin, spaces.find(frame.origin->space), w, cfg_
                                   );
                               });
        }
        case CondOp::in_space: {
            const auto &is = std::get<InSpaceOp>(op);
            if (same_snap) {
                const Slot sp = resolve_origin_sp();
                return sp != kNoSlot && spaces[sp].active_def == is.space.idx;
            }
            return with_mark(frame.ctx_mark, [&] {
                const Slot sp = spaces.find(frame.origin->space);
                return sp != kNoSlot && spaces[sp].active_def == is.space.idx;
            });
        }
        case CondOp::atmo_phase: {
            const auto &ap = std::get<AtmoPhaseOp>(op);
            if (same_snap) {
                const Slot sp = ap.named_space.uid != 0 ? spaces.find(0, ap.named_space.uid)
                                                        : resolve_origin_sp();
                return eval_atmo_phase(ap, sp, w, pop_clock, cfg_);
            }
            return with_mark(frame.ctx_mark, [&] {
                const Slot sp = ap.named_space.uid != 0 ? spaces.find(0, ap.named_space.uid)
                                                        : spaces.find(frame.origin->space);
                return eval_atmo_phase(ap, sp, w, pop_clock, cfg_);
            });
        }
        case CondOp::group_and:
        case CondOp::group_or:
            throw std::logic_error("Group instruction in primitive evaluator.");
        }
        std::unreachable();
    };

    if (prog->code.count == 1) {
        const auto &ins = code[0];
        const bool active = eval_prim(ins) != ins.inverted;
        return {active, uid, {ins.group_uid, ins.rule_index}, !active && explain && ins.has_hint};
    }

    groups_.clear();
    const std::uint32_t end = prog->code.begin + prog->code.count;
    std::uint32_t cur = prog->code.begin;
    while (cur != end) {
        const std::uint32_t addr = cur++;
        const auto &ins = instr_at(addr);
        if (ins.op == CondOp::group_and || ins.op == CondOp::group_or) {
            groups_.push_back({addr, kNoDef, kNoDef});
            continue;
        }
        bool active = eval_prim(ins) != ins.inverted;
        std::uint32_t witness = addr;
        while (!groups_.empty()) {
            auto &g = groups_.back();
            const auto &head = instr_at(g.head);
            if (g.first == kNoDef) g.first = witness;
            if (!active && (g.rejected == kNoDef || (!instr_at(g.rejected).has_hint && instr_at(witness).has_hint)))
                g.rejected = witness;
            const bool is_and = (head.op == CondOp::group_and);
            const bool decided =
                is_and ? (g.rejected != kNoDef &&
                          (!explain || instr_at(g.rejected).has_hint || head.last_hint == kNoDef ||
                           cur > head.last_hint))
                       : active;
            if (!decided && cur < head.end) break;
            cur = head.end;
            if (is_and) active = (g.rejected == kNoDef);
            if (is_and || !active) witness = (g.rejected == kNoDef) ? g.first : g.rejected;
            groups_.pop_back();
        }
        if (groups_.empty()) {
            const auto &w_ins = instr_at(witness);
            return {active, uid, {w_ins.group_uid, w_ins.rule_index}, !active && explain && w_ins.has_hint};
        }
    }
    reject_cond(uid, frame.author.uid, "empty-condition");
}

} // namespace neon
