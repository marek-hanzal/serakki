// long-file: 290 lines; cohesive Detail view and active Interaction view SKB3 projection.
#include "projection/projection.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "production/material_allocator.hpp"
#include "protocol/skb3_writer.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"

#include <algorithm>
#include <stdexcept>
#include <utility>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <vector>

namespace neon {

using serakki::identity::Identity;
using serakki::slot::Slot;

namespace {

template <typename T>
const T &admit(const Compiled<T> &v) {
    if (!v) throw Failure(WireErrorCode::invalid_runtime, v.error().message);
    return *v;
}

std::uint8_t work_status_code(std::uint64_t rem, bool runnable) noexcept {
    return !runnable ? 1U : (rem != 0 ? 2U : 3U);
}

void write_witness(Skb3Writer &w, const ConditionResult &gate) {
    if (!gate.condition_uid || gate.witness.rule_index == kNoDef)
        throw std::logic_error("Failed Condition lost its witness.");
    w.varint(gate.condition_uid);
    w.varint(gate.witness.rule_index);
    const std::uint8_t fl = static_cast<std::uint8_t>((gate.has_hint ? 1U : 0U) | (gate.witness.group_uid ? 2U : 0U));
    w.u8(fl);
    if (gate.witness.group_uid) w.varint(gate.witness.group_uid);
}

} // namespace

ProjectionService::LineViewState ProjectionService::build_detail_line(
    World &world,
    const ItemDef &item,
    const RecipeDef &line,
    Slot owner_slot,
    std::optional<Slot> active_job_slot
) {
    const bool paid = active_job_slot && world.job(*active_job_slot).recipe_uid == line.uid;
    ConditionResult vis{true, 0, {}, false};
    ConditionResult avail{false, 0, {}, false};
    ConditionResult run{false, 0, {}, false};
    std::optional<std::vector<MaterialAllocator::Availability>> readiness;

    if (owner_slot != kNoSlot) {
        vis = eval_recipe_gate(world, owner_slot, line.visible_idx, false);
        avail = eval_recipe_gate(world, owner_slot, line.available_idx, true);
        run = eval_recipe_gate(world, owner_slot, line.run_while_idx, true);
        if (vis.active || admit(item.ui) != ItemUi::production) {
            readiness = alloc_.inspect(world, owner_slot, line);
        }
    }

    const bool enabled = (owner_slot != kNoSlot) && (paid || avail.active) && run.active;
    const bool controllable =
        (owner_slot != kNoSlot) && world.item_hold(owner_slot) == 0 && vis.active && enabled;
    const bool mat_ready =
        readiness && std::ranges::all_of(*readiness, &MaterialAllocator::Availability::ready);
    const bool play_ready = (owner_slot != kNoSlot) && world.item_hold(owner_slot) == 0 &&
                            vis.active && avail.active && run.active && mat_ready && !active_job_slot;
    const bool can_cancel = controllable && admit(item.ui) == ItemUi::production && paid;
    const auto &blocking = (!paid && !avail.active) ? avail : run;

    std::optional<LineViewState::WorkInfo> work_info;
    if (vis.active && paid) {
        const auto &jb = world.job(*active_job_slot);
        work_info = LineViewState::WorkInfo{jb.id, world.job_remaining_ms(*active_job_slot), jb.duration_ms};
    }

    return {
        line.uid,
        line.runtime_ms,
        line.materials.size(),
        vis.active,
        enabled,
        controllable,
        paid,
        mat_ready,
        play_ready,
        can_cancel,
        work_info,
        std::move(readiness),
        (vis.active && !blocking.active && blocking.has_hint) ? std::optional{blocking} : std::nullopt,
    };
}

void ProjectionService::write_detail_line(Skb3Writer &w, const LineViewState &line) {
    w.varint(line.recipe_uid);
    const std::uint8_t fl = static_cast<std::uint8_t>(
        (line.controllable ? 1U : 0U) | (line.material_ready ? 2U : 0U) | (line.play_ready ? 4U : 0U) |
        (line.can_cancel ? 8U : 0U) | (line.blocking_hint ? 16U : 0U)
    );
    w.u8(fl);
    w.varint(line.runtime_ms);
    if (line.work) {
        w.u8(work_status_code(line.work->remaining_ms, line.enabled));
        w.varint(line.work->id);
        w.varint(line.work->remaining_ms);
        w.varint(line.work->duration_ms);
    } else {
        w.u8(0);
    }
    w.varint(line.input_count);
    for (std::size_t i = 0; i < line.input_count; ++i) {
        w.varint(i);
        if (line.paid) {
            w.u8(1);
        } else if (line.readiness) {
            w.u8(2);
            w.varint((*line.readiness)[i].available);
            w.bool_val((*line.readiness)[i].ready);
        } else {
            w.u8(0);
        }
    }
    if (line.blocking_hint) write_witness(w, *line.blocking_hint);
}

void ProjectionService::write_detail(
    Skb3Writer &w,
    World &world,
    std::uint64_t watch_id,
    const DetailSubject &subject
) {
    const Slot live = subject.removed ? kNoSlot : world.find_item(subject.item_id);
    if (live == kNoSlot && !subject.removed) {
        w.varint(watch_id);
        w.u8(0);
        return;
    }

    const serakki::item::state::ItemState *ret = subject.removed ? &*subject.removed : nullptr;
    const Identity id = live != kNoSlot ? world.item_id(live) : ret->id;
    const serakki::uid::Uid def_uid = live != kNoSlot ? world.item_uid(live) : ret->def_uid;
    const DefIdx def_idx = cfg_.find_item(def_uid);
    if (def_idx == kNoDef) {
        throw Failure(WireErrorCode::item_not_found, {{FailureField::item_uid, def_uid}}, "Detail Item is missing.");
    }
    const auto &item = cfg_.item(def_idx);
    const ItemUi ui = admit(item.ui);

    std::optional<Slot> active_job;
    if (live != kNoSlot) {
        if (const Slot js = world.item_job_slot(live); js != kNoSlot) active_job = js;
    }

    std::vector<LineViewState> states;
    if (ui == ItemUi::production || ui == ItemUi::action) {
        states.reserve(item.recipes.size());
        for (DefIdx ridx : item.recipes) {
            states.push_back(build_detail_line(world, item, cfg_.recipe(ridx), live, active_job));
        }
    }
    const bool is_action = (ui == ItemUi::action && item.recipes.size() == 1);
    const bool displayed = std::ranges::any_of(states, &LineViewState::visible);
    if (ui == ItemUi::action && !is_action) states.clear();
    if (!is_action) {
        std::erase_if(states, [](const LineViewState &s) { return !s.visible; });
        std::ranges::stable_sort(states, [](const LineViewState &a, const LineViewState &b) {
            return a.enabled && !b.enabled;
        });
    }
    const bool can_make = std::ranges::any_of(states, [](const LineViewState &s) {
        return s.visible && s.play_ready;
    });

    w.varint(watch_id);
    w.u8(live != kNoSlot ? 1U : 2U);
    w.varint(id);
    w.varint(def_uid);
    if (live != kNoSlot)
        w.write_loc(world.item_loc(live));
    else
        w.varint(subject.removed_at);

    w.varint(live != kNoSlot ? material_for(world, live) : admit(item.artwork).material_uid);

    if (live != kNoSlot) {
        const auto cs = world.item_counters(live);
        w.varint(cs.size());
        for (const auto &c : cs) {
            w.varint(c.uid);
            w.write_counter(c.state);
        }
    } else if (ret->counters) {
        w.varint(ret->counters->size());
        for (const auto &c : *ret->counters) {
            w.varint(c.uid);
            w.write_counter(c.state);
        }
    } else {
        w.varint(0);
    }

    const bool has_action = is_action && !states.empty();
    w.bool_val(has_action);
    if (has_action) write_detail_line(w, states.front());
    w.bool_val(live != kNoSlot && !active_job && can_make);
    if (is_action && !displayed) {
        w.varint(0);
    } else {
        w.varint(states.size());
        for (const auto &s : states) write_detail_line(w, s);
    }
    w.bool_val(active_job.has_value());
    if (active_job) {
        const auto &jb = world.job(*active_job);
        w.varint(jb.id);
        w.varint(world.job_remaining_ms(*active_job));
        w.varint(jb.duration_ms);
    }
}

void ProjectionService::write_interaction(
    Skb3Writer &w,
    const World &world,
    const ActiveInteractionView &inter,
    bool simple_mode
) {
    if (inter.invalidated != InteractionInvalidation::none) {
        w.bool_val(true);
        w.u8(0);
        w.varint(inter.id);
        w.u8(inter.invalidated == InteractionInvalidation::moved ? 0U : 1U);
        return;
    }
    const Slot src = world.find_item(inter.source.id);
    if (src == kNoSlot || world.item_uid(src) != inter.source.def_uid) {
        w.bool_val(false);
        return;
    }
    w.bool_val(true);
    w.u8(1);
    w.varint(inter.id);
    w.varint(inter.source.id);
    w.varint(inter.target_rev);
    w.bool_val(inter.target.has_value());
    if (inter.target) {
        const auto kind = move_.preview_drop(
            world,
            SemanticDropCommand{inter.hold, inter.source, inter.target->location, inter.target->occupant}
        );
        w.u8(static_cast<std::uint8_t>(kind));
    }
    w.bool_val(simple_mode);
    std::vector<Identity> candidates;
    if (simple_mode) {
        const DefIdx src_def = world.item_def(src);
        if (const Slot sp_slot = world.find_space(inter.source.location.space); sp_slot != kNoSlot) {
            for (Slot s = world.first_space_item(sp_slot); s != kNoSlot; s = world.next_space_item(s)) {
                if (s != src && world.item_hold(s) == 0 &&
                    move_.select_contact(src_def, world.item_def(s)).has_value()) {
                    candidates.push_back(world.item_id(s));
                }
            }
        }
    }
    w.varint(candidates.size());
    for (Identity cid : candidates) w.varint(cid);
}

} // namespace neon
