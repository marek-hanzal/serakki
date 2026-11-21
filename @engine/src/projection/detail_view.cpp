// long-file: 316 lines; Detail projection, production line status evaluation, and blocking hint synthesis.
#include "projection/projection.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "production/material_allocator.hpp"
#include "protocol/skb2_writer.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <algorithm>
#include <stdexcept>
#include <utility>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace neon {

namespace {

template <typename T>
const T &admit(const Compiled<T> &v) {
    if (!v) throw Failure(WireErrorCode::invalid_runtime, v.error().message);
    return *v;
}

std::string_view work_status_str(std::uint64_t rem, bool runnable) noexcept {
    return !runnable ? "paused" : (rem != 0 ? "running" : "awaiting-outcome");
}

void write_witness(Skb2Writer &w, const ConditionResult &gate) {
    if (!gate.condition_uid || gate.witness.rule_index == kNoDef)
        throw std::logic_error("Failed Condition lost its witness.");
    w.object(3U + (gate.witness.group_uid ? 1U : 0U));
    w.field("conditionUid", gate.condition_uid);
    w.field("ruleIndex", gate.witness.rule_index);
    w.field("hasHint", gate.has_hint);
    if (gate.witness.group_uid) w.field("ruleSetUid", gate.witness.group_uid);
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
        vis = eval_item_gate(world, owner_slot, line.visible, false);
        avail = eval_item_gate(world, owner_slot, line.available, true);
        run = eval_item_gate(world, owner_slot, line.run_while, true);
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

void ProjectionService::write_detail_line(Skb2Writer &w, const LineViewState &line) {
    w.object(line.blocking_hint ? 9U : 8U);
    w.field("productionUid", line.recipe_uid);
    w.field("enabled", line.controllable);
    w.field("runtimeMs", line.runtime_ms);
    w.field("materialVisualAvailable", line.material_ready);
    w.field("playReady", line.play_ready);
    w.key("controls");
    w.object(1);
    w.field("canCancel", line.can_cancel);
    w.key("work");
    w.object(line.work ? 4U : 1U);
    if (line.work) {
        w.field("status", work_status_str(line.work->remaining_ms, line.enabled));
        w.field("jobId", line.work->id);
        w.field("remainingMs", line.work->remaining_ms);
        w.field("durationMs", line.work->duration_ms);
    } else {
        w.field("status", "idle");
    }
    w.key("inputs");
    w.array(line.input_count);
    for (std::size_t i = 0; i < line.input_count; ++i) {
        w.object(line.paid ? 3U : (line.readiness ? 4U : 2U));
        w.field("inputIndex", i);
        w.field("paid", line.paid);
        if (line.paid) {
            w.field("ready", true);
        } else if (line.readiness) {
            w.field("availableQuantity", (*line.readiness)[i].available);
            w.field("ready", (*line.readiness)[i].ready);
        }
    }
    if (line.blocking_hint) {
        w.key("blockingHint");
        write_witness(w, *line.blocking_hint);
    }
}

void ProjectionService::write_detail(
    Skb2Writer &w,
    World &world,
    std::uint64_t watch_id,
    const DetailSubject &subject
) {
    const Slot live = subject.removed ? kNoSlot : world.find_item(subject.item_id);
    if (live == kNoSlot && !subject.removed) {
        w.object(7);
        w.field("watchId", watch_id);
        w.key("target");
        w.object(1);
        w.field("kind", "unavailable");
        w.field("materialUid", nullptr);
        w.key("counters");
        w.array(0);
        w.field("actionLine", nullptr);
        w.field("canMake", false);
        w.key("lines");
        w.array(0);
        return;
    }

    const CapturedItem *ret = subject.removed ? &*subject.removed : nullptr;
    const Identity id = live != kNoSlot ? world.item_id(live) : ret->id;
    const DefUid def_uid = live != kNoSlot ? world.item_uid(live) : ret->def_uid;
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

    w.object(active_job ? 8U : 7U);
    w.field("watchId", watch_id);
    w.key("target");
    w.object(4);
    w.field("kind", live != kNoSlot ? "live" : "removed");
    w.field("itemId", id);
    w.field("itemUid", def_uid);
    if (live != kNoSlot) {
        w.key("location");
        w.val_loc(world.item_loc(live));
    } else {
        w.field("removedAtSequence", subject.removed_at);
    }
    w.field("materialUid", live != kNoSlot ? material_for(world, live) : admit(item.artwork).material_uid);

    w.key("counters");
    const std::size_t c_off = w.open_array();
    std::size_t c_cnt = 0;
    auto emit_counter = [&](DefUid cuid, CounterState st) {
        const bool has_min = (st.bounds.mask & CounterBounds::kHasMin) != 0;
        const bool has_max = (st.bounds.mask & CounterBounds::kHasMax) != 0;
        w.object(2U + (has_min ? 1U : 0U) + (has_max ? 1U : 0U));
        w.field("uid", cuid);
        w.field("value", st.value.number());
        if (has_min) w.field("min", static_cast<double>(st.bounds.min_u) / 100.0);
        if (has_max) w.field("max", static_cast<double>(st.bounds.max_u) / 100.0);
        ++c_cnt;
    };
    if (live != kNoSlot) {
        for (const auto &c : world.item_counters(live)) emit_counter(c.uid, c.state);
    } else if (ret->counters) {
        for (const auto &c : *ret->counters) emit_counter(c.uid, c.state);
    }
    w.close_array(c_off, c_cnt);

    w.key("actionLine");
    if (is_action && !states.empty())
        write_detail_line(w, states.front());
    else
        w.null_val();
    w.field("canMake", live != kNoSlot && !active_job && can_make);
    w.key("lines");
    if (is_action && !displayed) {
        w.array(0);
    } else {
        w.array(states.size());
        for (const auto &s : states) write_detail_line(w, s);
    }
    if (active_job) {
        const auto &jb = world.job(*active_job);
        w.key("activeJob");
        w.object(3);
        w.field("jobId", jb.id);
        w.field("remainingMs", world.job_remaining_ms(*active_job));
        w.field("durationMs", jb.duration_ms);
    }
}

void ProjectionService::write_interaction(
    Skb2Writer &w,
    const World &world,
    const ActiveInteractionView &inter,
    bool simple_mode
) {
    if (inter.invalidated != InteractionInvalidation::none) {
        w.object(3);
        w.field("interactionId", inter.id);
        w.field("state", "invalidated");
        w.field("reason", inter.invalidated == InteractionInvalidation::moved ? "source-moved" : "source-unavailable");
        return;
    }
    const Slot src = world.find_item(inter.source.id);
    if (src == kNoSlot || world.item_uid(src) != inter.source.def_uid) {
        w.null_val();
        return;
    }
    w.object(6);
    w.field("interactionId", inter.id);
    w.field("state", "active");
    w.field("sourceItemId", inter.source.id);
    w.field("targetRevision", inter.target_rev);
    w.key("preview");
    if (inter.target) {
        const auto kind = move_.preview_drop(
            world,
            SemanticDropCommand{inter.hold, inter.source, inter.target->location, inter.target->occupant}
        );
        w.int_val(static_cast<std::uint8_t>(kind));
    } else {
        w.null_val();
    }
    w.key("assistance");
    w.object(2);
    w.field("enabled", simple_mode);
    w.key("candidateItemIds");
    const std::size_t off = w.open_array();
    std::size_t cnt = 0;
    if (simple_mode) {
        const DefIdx src_def = world.item_def(src);
        if (const Slot sp_slot = world.find_space(inter.source.location.space); sp_slot != kNoSlot) {
            for (Slot s = world.first_space_item(sp_slot); s != kNoSlot; s = world.next_space_item(s)) {
                if (s != src && world.item_hold(s) == 0 &&
                    move_.select_contact(src_def, world.item_def(s)).has_value()) {
                    w.int_val(world.item_id(s));
                    ++cnt;
                }
            }
        }
    }
    w.close_array(off, cnt);
}

} // namespace neon
