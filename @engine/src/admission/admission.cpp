#include "admission/admission.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "space-state/schema/space_state.hpp"
#include "world-state/fn/validate_world_state.hpp"
#include "world-state/schema/world_state.hpp"
#include "world/undo_journal.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"

#include <optional>
#include <stdexcept>
#include <unordered_map>
#include <cstddef>
#include <cstdint>
#include <utility>
#include <vector>

namespace neon {

using serakki::world::state::validate_world_state;
using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;

using serakki::atmosphere::state::AtmosphereTransitionState;
using serakki::world::state::WorldState;

void hydrate_world(World &world, const WorldState &img) {
    const auto &cfg = world.config();
    world.set_time(img.time);
    world.set_entry_seen(img.entry_seen);
    world.set_cheats(img.cheats_ever_enabled, img.speed_up);
    world.set_current_space(img.current_space);
    world.set_previous_space(img.previous_space);
    world.set_playlist(img.playlist_uid);
    world.set_has_atmosphere_map(img.atmospheres.has_value());

    for (const auto &sp : img.spaces) {
        const DefIdx active_idx = cfg.find_space(sp.active_def);
        world.import_space(sp.id, sp.owner, sp.creating_def, active_idx);
    }

    for (const auto &it : img.items) {
        const DefIdx def_idx = cfg.find_item(it.def_uid);
        const Slot sp_slot = world.find_space(it.location.space);
        ItemCounters counters;
        if (it.counters) {
            counters.reserve(static_cast<std::uint32_t>(it.counters->size()));
            for (const auto &c : *it.counters) {
                counters.push_back({c.uid, cfg.find_counter(c.uid), c.state});
            }
        }
        ItemDeadlines deadlines;
        if (it.schedule) {
            const auto &def = cfg.item(def_idx);
            deadlines.resize(static_cast<std::uint32_t>(def.interval_receipts.size()), 0);
            for (const auto &ph : *it.schedule) {
                for (std::uint32_t rslot = 0; rslot < def.interval_receipts.size(); ++rslot) {
                    if (def.intervals[def.interval_receipts[rslot]].uid == ph.uid) {
                        deadlines[rslot] = ph.remaining_ms;
                        break;
                    }
                }
            }
        }
        world.import_item(
            it.id,
            it.revision,
            it.hold,
            def_idx,
            it.location,
            sp_slot,
            it.counters.has_value(),
            std::move(counters),
            it.schedule.has_value(),
            std::move(deadlines)
        );
    }

    for (const auto &jb : img.jobs) {
        const Slot owner_slot = world.find_item(jb.owner);
        const DefIdx recipe_idx = cfg.find_recipe(world.item_def(owner_slot), jb.recipe);
        world.import_job(jb.id, owner_slot, recipe_idx, jb.duration_ms, jb.remaining_ms);
    }

    if (img.atmospheres) {
        for (const auto &at : *img.atmospheres) {
            const Slot sp_slot = world.find_space(at.space_id);
            const DefIdx target_idx = cfg.find_atmosphere(at.target_uid);
            if (sp_slot != kNoSlot && target_idx != kNoDef) {
                world.install_atmosphere(sp_slot, target_idx, at.transition);
            }
        }
    }

    world.finalize_import();
    world.clear_dirty();
}

static void validate_live_world(const World &world) {
    WorldState img{};
    img.time = world.time();
    img.entry_seen = world.entry_seen();
    img.cheats_ever_enabled = world.cheats_ever_enabled();
    img.speed_up = world.speed_up();
    img.current_space = world.current_space();
    img.previous_space = world.previous_space();
    img.playlist_uid = world.playlist_uid();

    const auto &cfg = world.config();
    for (Slot s = world.first_space(); s != kNoSlot; s = world.next_space(s)) {
        const auto &sp = world.space(s);
        img.spaces.push_back({sp.id, sp.owner_id, sp.creating_def, cfg.space(sp.active_def).uid});
    }
    for (Slot s = world.first_item(); s != kNoSlot; s = world.next_item(s)) {
        img.items.push_back(world.read_item_state(s, true));
    }
    for (Slot s = world.first_job(); s != kNoSlot; s = world.next_job(s)) {
        const auto &jb = world.job(s);
        const Uid recipe_uid = cfg.recipe(jb.recipe_idx).uid;
        img.jobs.push_back({jb.id, world.item_id(jb.owner_slot), recipe_uid, jb.duration_ms, world.job_remaining_ms(s)});
    }
    if (world.has_atmosphere_map()) {
        img.atmospheres.emplace();
        for (Slot s = world.first_atmo_space(); s != kNoSlot; s = world.next_atmo_space(s)) {
            const auto &sp = world.space(s);
            std::optional<AtmosphereTransitionState> transition;
            if (sp.atmo.from_uid != 0) {
                transition = AtmosphereTransitionState{sp.atmo.from_uid, sp.atmo.duration_ms, sp.atmo.elapsed_ms};
            }
            img.atmospheres->push_back({sp.id, cfg.atmosphere(sp.atmo.target_idx).uid, transition});
        }
    }
    validate_world_state(img, cfg);
}

void inspect_world_invariants(const World &world) {
    validate_live_world(world);
    // Verify spatial grids & population counts match canonical item list.
    const auto &cfg = world.config();
    std::uint32_t counted_items = 0;
    for (Slot s = world.first_item(); s != kNoSlot; s = world.next_item(s)) {
        ++counted_items;
        const auto loc = world.item_loc(s);
        const Slot sp_slot = world.find_space(loc.space);
        if (sp_slot == kNoSlot || world.item_space_slot(s) != sp_slot)
            throw std::logic_error("Item space slot mismatch.");
        if (world.occupant_at(sp_slot, loc.x, loc.y) != s)
            throw std::logic_error("Grid occupant index mismatch.");
    }
    if (counted_items != world.item_count())
        throw std::logic_error("Live item count mismatch.");
    std::uint32_t counted_spaces = 0;
    std::unordered_map<Identity, std::vector<Slot>> expected_owned;
    for (Slot s = world.first_space(); s != kNoSlot; s = world.next_space(s)) {
        ++counted_spaces;
        const auto &sp = world.space(s);
        if (sp.owner_id != 0) expected_owned[sp.owner_id].push_back(s);
        std::uint32_t sp_items = 0;
        for (Slot it = sp.item_head; it != kNoSlot; it = world.next_space_item(it)) ++sp_items;
        if (sp_items != sp.item_count) throw std::logic_error("Space item count mismatch.");
        if (sp.empty_count + sp.item_count != cfg.space(sp.active_def).enabled_cells.size())
            throw std::logic_error("Space empty count mismatch.");
    }
    if (counted_spaces != world.space_count())
        throw std::logic_error("Space count mismatch.");
    if (expected_owned.size() != world.owned_space_owner_count())
        throw std::logic_error("Owned space index owner count mismatch.");
    for (const auto &[owner_id, slots] : expected_owned) {
        std::size_t idx = 0;
        for (Slot s = world.first_owned_space(owner_id); s != kNoSlot; s = world.next_owned_space(s)) {
            if (idx >= slots.size() || slots[idx] != s)
                throw std::logic_error("Owned space index order mismatch.");
            ++idx;
        }
        if (idx != slots.size()) throw std::logic_error("Owned space index length mismatch.");
    }
}

} // namespace neon
