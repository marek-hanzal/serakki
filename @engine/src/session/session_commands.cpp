// long-file: 624 lines; routes admitted gameplay, UI and Studio commands in domain and transaction order.
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"
#include "skb3-command/schema/operation.hpp"
#include "skb3-activation/schema/result.hpp"
#include "session/session.hpp"
#include "board/fn/occupant.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "drop/fn/execute.hpp"
#include "drop/schema/command.hpp"
#include "drop/schema/exact_command.hpp"
#include "drop/schema/semantic_command.hpp"
#include "drop/schema/semantic_occupant.hpp"
#include "error/failure.hpp"
#include "job/fn/cancel.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "outcome/fn/failure.hpp"
#include "outcome/outcome_types.hpp"
#include "placement/fn/plan.hpp"
#include "production-control/fn/enabled.hpp"
#include "production/fn/failure.hpp"
#include "production/fn/start.hpp"
#include "production/schema/start_block.hpp"
#include "production/schema/start_refusal.hpp"
#include "receive/fn/execute.hpp"
#include "receive/schema/command.hpp"
#include "receive/schema/result.hpp"
#include "item-reference/schema/reference.hpp"
#include "item-reference/schema/board.hpp"
#include "skb3-drop/fn/read.hpp"
#include "skb3-item-reference/fn/read.hpp"
#include "skb3-origin/fn/read.hpp"
#include "skb3-receive/fn/read.hpp"
#include "simulation/fn/advance.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"
#include "command-result/schema/advance.hpp"
#include "command-result/schema/hold.hpp"
#include "command-result/schema/job.hpp"
#include "command-result/schema/relocation.hpp"
#include "command-result/schema/result.hpp"
#include "command-result/schema/terminal.hpp"
#include "interaction-view/schema/target.hpp"
#include "skb3-origin/schema/kind.hpp"
#include "skb3-location/fn/read.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"

#include <cstdint>
#include <expected>
#include <memory>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>
#include <variant>

namespace serakki {
namespace skb3 {
struct Reader;
}  // namespace skb3
}  // namespace serakki

namespace serakki::random {
class RandomService;
}

namespace neon {

namespace wire = serakki::skb3;

using serakki::skb3::Reader;
using serakki::skb3::command::Operation;
using serakki::item::reference::Reference;
using OriginKind = serakki::skb3::origin::Kind;
using serakki::command::result::CommandResult;

using serakki::runtime::Runtime;

using serakki::item::record::DisappearRecord;
using serakki::item::record::PlaceRecord;
using serakki::item::record::SpawnRecord;

using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::grid::Position;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

void check_non_ui_origin(OriginKind k) {
    if (k != OriginKind::tool && k != OriginKind::board_bare) bad_msg("Invalid origin kind.");
}

void check_ui_origin(OriginKind k) {
    if (k == OriginKind::board_bare) bad_msg("Invalid UI origin kind.");
}

Slot resolve_item_ref(const Runtime &w, const Reference &ref) {
    const Slot s = w.items().find(ref.item);
    if (ref.exact) {
        if (s == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, ref.item}}, "Item missing.");
        if (w.items().revision(s) != ref.revision)
            throw Failure(WireErrorCode::revision_conflict, {{FailureField::entity_id, ref.item}}, "Stale revision.");
        return s;
    }
    if (s == kNoSlot || w.item_uid(s) != ref.definition || w.items().location(s) != ref.location) {
        throw Failure(
            WireErrorCode::board_item_reference_conflict,
            {{FailureField::item_id, ref.item}},
            "Item reference conflict."
        );
    }
    return s;
}

} // namespace

serakki::command::result::TerminalResult Session::retire_item(Slot item_slot) {
    const Identity id = runtime_.items().id(item_slot);
    if (runtime_.items().hold(item_slot) != 0)
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
    const BoardLocation loc = runtime_.items().location(item_slot);
    const Uid uid = runtime_.item_uid(item_slot);
    records_.append(DisappearRecord{id, uid, loc, 0, true});
    const auto root_capture = records_.append_item_retirement(
        runtime_.retire_item_tree(item_slot, cfg_->start().current_space.uid)
    );
    if (!root_capture) throw std::logic_error("Exact retirement lost its terminal capture.");
    return serakki::command::result::TerminalResult{*root_capture};
}

serakki::command::result::JobSnapshot Session::start_line(Slot owner_slot, DefIdx recipe_idx, bool require_visible) {
    const serakki::runtime::undo::Mark mark = runtime_.undo_mark();
    const DefIdx def_idx = runtime_.items().definition_index(owner_slot);
    serakki::condition::Context context{
        runtime_,
        mark,
        mark,
        mark,
        owner_slot,
        runtime_.items().id(owner_slot),
        runtime_.items().location(owner_slot),
        {cfg_->item(def_idx).uid, def_idx},
    };
    if (require_visible) {
        const DefIdx visible_idx = cfg_->recipe(recipe_idx).visible_idx;
        if (visible_idx != kNoDef && !serakki::condition::evaluate(visible_idx, context, condition_scratch_).active)
            throw Failure(WireErrorCode::action_line_unavailable, "Action recipe is hidden.");
    }
    auto started = serakki::production::start(
        runtime_, records_, owner_slot, recipe_idx, context, condition_scratch_, input_scratch_
    );
    if (!started) throw serakki::production::failure(started.error());
    const auto &j = runtime_.jobs()[*started];
    return {j.id, runtime_.items().id(owner_slot), cfg_->recipe(j.recipe_idx).uid, j.duration_ms,
            runtime_.job_remaining_ms(*started)};
}

void Session::cancel_job(Slot job_slot) {
    if (auto res = serakki::job::cancel(runtime_, records_, job_slot); !res) {
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, res.error()}}, "Item is held.");
    }
}

CommandResult Session::dispatch_command(Operation op, Reader &r, RandomService &candidate_rng) {
    const auto &items = runtime_.items();
    switch (op) {
    case Operation::ui_item_activate:
    case Operation::ui_production_start:
    case Operation::ui_production_cancel_job:
    case Operation::ui_interaction_start:
    case Operation::ui_interaction_cancel:
    case Operation::ui_interaction_execute:
        return dispatch_ui_command(op, r, candidate_rng);

    case Operation::session_preferences: {
        const bool simple = wire::reader::boolean(r);
        require_wire_complete(r);
        cand_simple_mode_ = simple;
        return std::monostate{};
    }
    case Operation::world_set_time: {
        const auto time_of_day_ms = wire::reader::safe_int(r, false);
        require_wire_complete(r);
        const auto t = Clock::admit_integer(time_of_day_ms);
        if (!t) throw Failure(WireErrorCode::invalid_runtime, "World time out of range.");
        runtime_.set_time(*t);
        return std::monostate{};
    }
    case Operation::game_start: {
        require_wire_complete(r);
        if (runtime_.current_space() != 0 || items.count() != 0 || runtime_.spaces().count() != 0) {
            throw Failure(
                WireErrorCode::runtime_not_empty,
                {{FailureField::item_count, static_cast<std::uint64_t>(items.count())}},
                "The Game runtime is already initialized."
            );
        }
        for (const DefRef &sp_ref : cfg_->start().initial_spaces) {
            if (!sp_ref.found()) {
                throw Failure(
                    WireErrorCode::space_not_found,
                    {{FailureField::space_uid, sp_ref.uid}},
                    "Initial Space definition is missing."
                );
            }
            (void)runtime_.ensure_global_space(sp_ref.idx, &records_);
        }
        const Slot home = runtime_.spaces().find(0, cfg_->start().current_space.uid);
        if (home == kNoSlot)
            throw Failure(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, cfg_->start().current_space.uid}},
                "Home Space was not initialized."
            );
        runtime_.set_current_space(runtime_.spaces()[home].id);
        return std::monostate{};
    }
    case Operation::item_spawn: {
        const Uid uid = wire::reader::uid(r);
        std::optional<BoardLocation> supplied;
        if (wire::reader::boolean(r)) supplied = wire::location::read(r);
        require_wire_complete(r);
        const DefIdx def_idx = cfg_->find_item(uid);
        if (def_idx == kNoDef) {
            throw Failure(
                WireErrorCode::item_not_found,
                {{FailureField::item_uid, uid}},
                "Item definition is missing."
            );
        }
        const Identity sp_id = supplied ? supplied->space : runtime_.current_space();
        const Slot sp_slot = runtime_.spaces().find(sp_id);
        if (sp_slot == kNoSlot) {
            std::vector<FailureRef> refs;
            if (sp_id) refs.emplace_back(FailureField::space, sp_id);
            throw Failure(WireErrorCode::space_not_found, std::move(refs), "Space has no active Board.");
        }
        const auto &space = runtime_.spaces()[sp_slot];
        const auto &sdef = cfg_->space(space.active_def);
        const Position anchor = supplied ? *supplied : Position{sdef.width / 2U, sdef.height / 2U};
        const auto cells = serakki::placement::plan(
            space, sdef, anchor, PlacementKind::drop, 1, std::nullopt, candidate_rng, placement_scratch_
        );
        if (!cells) throw serakki::outcome::failure(OutcomeRefusal{FullRefusal{}, "board:full"});
        const Position pt = (*cells)[0];
        const Slot spawned = runtime_.spawn_item(def_idx, sp_slot, pt.x, pt.y);
        records_.append(SpawnRecord{items.id(spawned), uid, 0, {pt, sp_id}});
        return spawned;
    }
    case Operation::interaction_hold: {
        const Identity item = wire::reader::safe_int(r, true);
        const Uid uid = wire::reader::uid(r);
        const BoardLocation loc = wire::location::read(r);
        require_wire_complete(r);
        const Slot s = items.find(item);
        if (s == kNoSlot || runtime_.item_uid(s) != uid || items.location(s) != loc || items.hold(s) != 0)
            return std::optional<serakki::command::result::HoldResult>{std::nullopt};
        return std::optional<serakki::command::result::HoldResult>{serakki::command::result::HoldResult{item, runtime_.hold_item(s)}};
    }
    case Operation::interaction_release: {
        const Identity id = wire::reader::safe_int(r, true);
        const Identity hold = wire::reader::safe_int(r, true);
        require_wire_complete(r);
        if (const Slot s = items.find(id); s != kNoSlot && items.hold(s) == hold) {
            runtime_.release_hold(s);
        }
        return std::monostate{};
    }
    case Operation::item_remove: {
        const OriginKind origin = serakki::skb3::origin::read(r);
        const Reference ref = serakki::skb3::item::reference::read(r);
        require_wire_complete(r);
        if ((origin != OriginKind::tool && origin != OriginKind::board_ui) || (origin == OriginKind::tool) != ref.exact)
            bad_msg("Removal reference does not match origin.");
        const Slot s = resolve_item_ref(runtime_, ref);
        if (const Identity space = items.location(s).space; space != runtime_.current_space()) {
            throw Failure(
                WireErrorCode::item_outside_active_space,
                {{FailureField::item_id, ref.item}, {FailureField::space, space}},
                "Item is not in the active Space."
            );
        }
        return retire_item(s);
    }
    case Operation::studio_show_space: {
        const Identity sp_id = wire::reader::safe_int(r, true);
        require_wire_complete(r);
        if (runtime_.spaces().find(sp_id) == kNoSlot) {
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space not initialized.");
        }
        runtime_.set_current_space(sp_id);
        return std::monostate{};
    }
    case Operation::studio_relocate_item: {
        const Identity id = wire::reader::safe_int(r, true);
        const BoardLocation dst = wire::location::read(r);
        require_wire_complete(r);
        const Slot s = items.find(id);
        if (s == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, id}}, "Item does not exist.");
        if (items.hold(s) != 0)
            throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
        Slot anc = runtime_.spaces().find(dst.space);
        while (anc != kNoSlot && runtime_.spaces()[anc].owner_id != 0) {
            const Identity o = runtime_.spaces()[anc].owner_id;
            if (o == id) {
                throw Failure(
                    WireErrorCode::placement_unavailable,
                    {{FailureField::reason, "inventory:self"}},
                    "inventory:self"
                );
            }
            const Slot p = items.find(o);
            if (p == kNoSlot) break;
            anc = items.space_slot(p);
        }
        const Slot dst_sp = runtime_.spaces().find(dst.space);
        if (dst_sp == kNoSlot) {
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, dst.space}}, "Space missing.");
        }
        const auto &board = runtime_.spaces()[dst_sp];
        const auto &sdef = cfg_->space(board.active_def);
        const Slot occ = serakki::board::occupant(board, dst.x, dst.y);
        if (!sdef.contains(dst.x, dst.y) || (occ != kNoSlot && occ != s)) {
            throw Failure(WireErrorCode::placement_unavailable, {{FailureField::reason, "board:full"}}, "board:full");
        }
        const BoardLocation prev = items.location(s);
        const Uid uid = runtime_.item_uid(s);
        if (prev == dst)
            (void)runtime_.revise_item(s);
        else
            runtime_.relocate_item(s, dst_sp, dst.x, dst.y, true);
        records_.append(PlaceRecord{id, uid, prev, dst, id});
        return serakki::command::result::RelocationResult{id, uid, prev, dst};
    }
    case Operation::studio_reset_space: {
        const Identity sp_id = wire::reader::safe_int(r, true);
        const Uid sp_uid = wire::reader::uid(r);
        require_wire_complete(r);
        const DefIdx def_idx = cfg_->find_space(sp_uid);
        if (def_idx == kNoDef)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space_uid, sp_uid}}, "Space def missing.");
        const Slot sp_slot = runtime_.spaces().find(sp_id);
        if (sp_slot == kNoSlot)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space missing.");
        runtime_.reset_space(sp_slot, def_idx, records_, cfg_->start().current_space.uid);
        return std::monostate{};
    }
    case Operation::production_start:
    case Operation::item_activate: {
        const bool is_act = (op == Operation::item_activate);
        const OriginKind origin = serakki::skb3::origin::read(r);
        Reference ref{};
        Identity owner_id = 0;
        Uid recipe_uid = 0;
        if (is_act) {
            ref = serakki::skb3::item::reference::read(r);
            owner_id = ref.item;
        } else {
            owner_id = wire::reader::safe_int(r, true);
            recipe_uid = wire::reader::uid(r);
        }
        require_wire_complete(r);
        check_non_ui_origin(origin);
        if (is_act) {
            if (ref.exact) bad_msg("Activation requires Board reference.");
            (void)resolve_item_ref(runtime_, ref);
            if (ref.location.space != runtime_.current_space()) {
                throw Failure(
                    WireErrorCode::board_item_reference_conflict,
                    {{FailureField::item_id, owner_id}},
                    "Item not in active Space."
                );
            }
        }
        const Slot owner = items.find(owner_id);
        if (owner == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, owner_id}}, "Owner missing.");
        const DefIdx def_idx = items.definition_index(owner);
        DefIdx ridx = cfg_->find_recipe(def_idx, recipe_uid);
        if (is_act) {
            const auto &idef = cfg_->item(def_idx);
            if (idef.recipes.size() != 1)
                throw Failure(WireErrorCode::action_line_unavailable, "Action requires exactly one recipe.");
            ridx = idef.recipes.front();
        }
        if (ridx == kNoDef) {
            throw Failure(
                WireErrorCode::production_line_not_found,
                {{FailureField::item_id, owner_id}, {FailureField::production_uid, recipe_uid}},
                "Production recipe missing."
            );
        }
        return start_line(owner, ridx, is_act);
    }
    case Operation::production_cancel_job: {
        const OriginKind origin = serakki::skb3::origin::read(r);
        const Identity owner_id = wire::reader::safe_int(r, true);
        const Identity job_id = wire::reader::safe_int(r, true);
        require_wire_complete(r);
        check_non_ui_origin(origin);
        const Slot js = runtime_.jobs().find(job_id);
        if (js == kNoSlot || items.id(runtime_.jobs()[js].owner_slot) != owner_id) return false;
        cancel_job(js);
        return true;
    }
    case Operation::simulation_advance: {
        const std::uint64_t steps = wire::reader::safe_int(r, false);
        require_wire_complete(r);
        if (steps > 6000) bad_msg("Simulation advancement exceeds 6000 steps.");
        serakki::simulation::advance(
            runtime_, records_, candidate_rng, steps, simulation_scratch_, outcome_scratch_, input_scratch_
        );
        return serakki::command::result::AdvanceResult{steps, steps * kStepMs};
    }
    case Operation::interaction_drop: {
        const std::uint8_t kind = wire::reader::u8(r);
        serakki::drop::Command command;
        if (kind == 0U) {
            const Identity hold = wire::reader::boolean(r) ? wire::reader::safe_int(r, true) : 0;
            command = serakki::skb3::drop::read_semantic(r, hold);
        } else if (kind == 1U) {
            command = serakki::skb3::drop::read_exact(r);
        } else {
            wire::reader::fail(r);
        }
        require_wire_complete(r);
        return serakki::drop::execute(
            runtime_, records_, command, candidate_rng, outcome_scratch_, input_scratch_
        );
    }
    case Operation::internal_apply_receive: {
        const auto command = serakki::skb3::receive::read(r);
        require_wire_complete(r);
        return serakki::receive::execute(
            runtime_, records_, command, candidate_rng, outcome_scratch_, input_scratch_
        );
    }
    }
    require_wire_complete(r);
    throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
}

CommandResult Session::dispatch_ui_command(Operation op, Reader &r, RandomService &candidate_rng) {
    const auto &items = runtime_.items();
    switch (op) {
    case Operation::ui_item_activate: {
        const OriginKind origin = serakki::skb3::origin::read(r);
        const Reference ref = serakki::skb3::item::reference::read(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (ref.exact) bad_msg("UI activation requires semantic identity.");
        const Slot owner = items.find(ref.item);
        if (owner == kNoSlot || runtime_.item_uid(owner) != ref.definition || items.location(owner) != ref.location)
            return serakki::skb3::activation::Result::stale;
        const auto &idef = cfg_->item(items.definition_index(owner));
        if (idef.trigger == ItemTrigger::open)
            return serakki::skb3::activation::Result::open_detail;
        const DefIdx ridx = idef.recipes.front();
        const serakki::runtime::undo::Mark mark = runtime_.undo_mark();
        serakki::condition::Context context{
            runtime_, mark, mark, mark, owner, ref.item, items.location(owner), {idef.uid, idef.idx}
        };
        const DefIdx visible_idx = cfg_->recipe(ridx).visible_idx;
        if (visible_idx != kNoDef && !serakki::condition::evaluate(visible_idx, context, condition_scratch_).active)
            return serakki::skb3::activation::Result::open_detail;
        auto started = serakki::production::start(
            runtime_, records_, owner, ridx, context, condition_scratch_, input_scratch_
        );
        if (!started) {
            if (started.error().block == serakki::production::StartBlock::held)
                throw serakki::production::failure(started.error());
            return serakki::skb3::activation::Result::open_detail;
        }
        return serakki::skb3::activation::Result::accepted;
    }
    case Operation::ui_production_start:
    case Operation::ui_production_cancel_job: {
        const bool is_cancel = (op == Operation::ui_production_cancel_job);
        const OriginKind origin = serakki::skb3::origin::read(r);
        const Identity owner_id = wire::reader::safe_int(r, true);
        const Uid owner_uid = wire::reader::uid(r);
        const BoardLocation owner_loc = wire::location::read(r);
        Uid recipe_uid = 0;
        Identity job_id = 0;
        if (is_cancel)
            job_id = wire::reader::safe_int(r, true);
        else
            recipe_uid = wire::reader::uid(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (origin == OriginKind::tool) bad_msg("UI production command requires UI origin.");
        Slot job_slot = kNoSlot;
        if (is_cancel) {
            job_slot = runtime_.jobs().find(job_id);
            if (job_slot == kNoSlot || items.id(runtime_.jobs()[job_slot].owner_slot) != owner_id) return false;
        }
        const Reference ref{owner_id, 0, owner_uid, owner_loc, false};
        const Slot owner = resolve_item_ref(runtime_, ref);
        const DefIdx ridx = is_cancel ? runtime_.jobs()[job_slot].recipe_idx
                                      : cfg_->find_recipe(items.definition_index(owner), recipe_uid);
        if (ridx == kNoDef ||
            !serakki::production::control::enabled(
                runtime_,
                owner,
                ridx,
                job_slot != kNoSlot ? std::optional{runtime_.jobs()[job_slot].id} : std::nullopt,
                condition_scratch_
            )) {
            const Uid unavailable_uid = is_cancel ? cfg_->recipe(ridx).uid : recipe_uid;
            throw Failure(
                WireErrorCode::control_unavailable,
                {{FailureField::item_id, owner_id}, {FailureField::production_uid, unavailable_uid}},
                "Line control is unavailable."
            );
        }
        if (is_cancel) {
            cancel_job(job_slot);
            return true;
        }
        return start_line(owner, ridx, false);
    }
    case Operation::ui_interaction_start: {
        const std::uint64_t id = wire::reader::safe_int(r, false);
        const OriginKind origin = serakki::skb3::origin::read(r);
        const Reference ref = serakki::skb3::item::reference::read(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (ref.exact) bad_msg("Interaction start requires semantic identity.");
        if (interaction_.retired_through && id <= *interaction_.retired_through) return false;
        if (interaction_.active) {
            throw Failure(
                WireErrorCode::interaction_busy,
                {{FailureField::item_id, ref.item}},
                "Another interaction owns the source."
            );
        }
        interaction_to_retire_ = id;
        const Slot owner = items.find(ref.item);
        if (owner == kNoSlot || runtime_.item_uid(owner) != ref.definition || items.location(owner) != ref.location ||
            items.hold(owner) != 0)
            return false;
        const Identity hold = runtime_.hold_item(owner);
        interaction_to_start_ = serakki::interaction::view::View{
            id, hold, {ref.item, ref.definition, ref.location}, 0, {}, serakki::interaction::view::Invalidation::none
        };
        return true;
    }
    case Operation::ui_interaction_cancel: {
        const std::uint64_t id = wire::reader::safe_int(r, false);
        require_wire_complete(r);
        interaction_to_retire_ = id;
        if (const auto &gesture = interaction_.active; gesture && gesture->id == id && gesture->hold) {
            if (const Slot source_slot = items.find(gesture->source.id);
                source_slot != kNoSlot && items.hold(source_slot) == gesture->hold) {
                runtime_.release_hold(source_slot);
            }
        }
        return std::monostate{};
    }
    case Operation::ui_interaction_execute: {
        const std::uint8_t kind = wire::reader::u8(r);
        serakki::drop::Command command;
        if (kind == 0U) {
            const std::uint64_t id = wire::reader::safe_int(r, false);
            const auto target = serakki::skb3::drop::read_target(r);
            require_wire_complete(r);
            interaction_to_retire_ = id;
            const auto &gesture = interaction_.active;
            if (!gesture || gesture->id != id ||
                gesture->invalidated != serakki::interaction::view::Invalidation::none || !gesture->hold) {
                throw Failure(WireErrorCode::interaction_retired, "Interaction no longer owns its source.");
            }
            command = serakki::drop::SemanticCommand{gesture->hold, gesture->source, target.location, target.occupant};
        } else if (kind == 1U) {
            const OriginKind origin = serakki::skb3::origin::read(r);
            command = serakki::skb3::drop::read_semantic(r, 0);
            require_wire_complete(r);
            check_ui_origin(origin);
        } else if (kind == 2U) {
            command = serakki::skb3::drop::read_exact(r);
            require_wire_complete(r);
        } else {
            wire::reader::fail(r);
            require_wire_complete(r);
        }
        return serakki::drop::execute(
            runtime_, records_, command, candidate_rng, outcome_scratch_, input_scratch_
        );
    }
    default:
        throw Failure(WireErrorCode::unsupported_operation, "Unknown UI command.");
    }
}

} // namespace neon
