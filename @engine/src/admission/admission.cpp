// long-file: 396 lines; positional checkpoint reading, World hydration, and live integrity checks.
#include "admission/admission.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/failure.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3_reader.hpp"
#include "random/service/random_service.hpp"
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

#include <algorithm>
#include <limits>
#include <optional>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <utility>
#include <vector>

namespace neon {

using serakki::checkpoint::Checkpoint;
using serakki::world::state::validate_world_state;
using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

using serakki::atmosphere::state::AtmosphereState;
using serakki::atmosphere::state::AtmosphereTransitionState;
using serakki::counter::state::CounterState;
using serakki::item::state::ItemCounterState;
using serakki::item::state::ItemIntervalState;
using serakki::item::state::ItemState;
using serakki::world::state::WorldState;

[[noreturn]] void malformed_checkpoint() {
    throw Failure(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
}

} // namespace

Checkpoint admit_checkpoint_skb3(Skb3Reader &r, const Config &cfg) {
    auto check_wire = [&]() {
        if (r.failed()) r.require_complete();
    };
    const auto seq = r.safe_int(false);
    const auto cursor = r.safe_int(false);
    RandomService::Words words{};
    bool words_oob = false;
    for (std::uint32_t i = 0; i < 4; ++i) {
        const auto encoded_word = r.safe_int(false);
        if (encoded_word > std::numeric_limits<RandomService::Word>::max()) words_oob = true;
        words[i] = static_cast<RandomService::Word>(encoded_word);
    }

    WorldState img{};
    const std::uint8_t flags = r.flags(0x3FU);
    check_wire();
    img.entry_seen = (flags & 1U) != 0;
    img.cheats_ever_enabled = (flags & 2U) != 0;
    img.speed_up = (flags & 4U) != 0;
    const auto time_of_day_ms = r.safe_int(false);
    img.current_space = r.safe_int(false);
    if (flags & 8U) img.previous_space = r.safe_int(true);
    if (flags & 16U) img.playlist_uid = r.uid();
    check_wire();

    const std::size_t sp_n = r.count(4);
    check_wire();
    img.spaces.reserve(sp_n);
    for (std::size_t i = 0; i < sp_n; ++i) {
        const Identity id = r.safe_int(true);
        const Identity owner = r.safe_int(false);
        const Uid cdef = r.uid();
        const Uid adef = r.uid();
        check_wire();
        img.spaces.push_back({id, owner, cdef, adef});
    }

    bool semantic_bad = words_oob || ((words[0] | words[1] | words[2] | words[3]) == 0);
    const auto admitted_time = Clock::admit_integer(time_of_day_ms);
    if (!admitted_time)
        semantic_bad = true;
    else
        img.time = *admitted_time;

    const std::size_t it_n = r.count(7);
    check_wire();
    img.items.reserve(it_n);
    for (std::size_t i = 0; i < it_n; ++i) {
        ItemState ci{};
        ci.id = r.safe_int(true);
        ci.revision = r.safe_int(true);
        const std::uint8_t ifl = r.flags(7U);
        if (ifl & 1U) ci.hold = r.safe_int(true);
        ci.def_uid = r.uid();
        ci.location = r.read_loc();
        check_wire();
        if (ifl & 2U) {
            const std::size_t cn = r.count(3);
            check_wire();
            ci.counters.emplace();
            ci.counters->reserve(cn);
            for (std::size_t j = 0; j < cn; ++j) {
                const Uid cuid = r.uid();
                const std::uint8_t cfl = r.flags(3U);
                const auto val = CounterVal::admit_integer(r.zigzag());
                CounterState st{val.value_or(CounterVal{}), {}};
                if (!val) semantic_bad = true;
                if (cfl & 1U) {
                    const auto mn = CounterVal::admit_integer(r.zigzag());
                    if (!mn)
                        semantic_bad = true;
                    else {
                        st.bounds.min_u = mn->units;
                        st.bounds.mask |= CounterBounds::kHasMin;
                    }
                }
                if (cfl & 2U) {
                    const auto mx = CounterVal::admit_integer(r.zigzag());
                    if (!mx)
                        semantic_bad = true;
                    else {
                        st.bounds.max_u = mx->units;
                        st.bounds.mask |= CounterBounds::kHasMax;
                    }
                }
                check_wire();
                if (!st.bounds.admits(st.value)) semantic_bad = true;
                ci.counters->push_back({cuid, st});
            }
            std::ranges::sort(*ci.counters, {}, &ItemCounterState::uid);
        }
        if (ifl & 4U) {
            const std::size_t sn = r.count(2);
            check_wire();
            ci.schedule.emplace();
            ci.schedule->reserve(sn);
            for (std::size_t j = 0; j < sn; ++j) {
                const Uid suid = r.uid();
                const std::uint64_t rem = r.safe_int(false);
                check_wire();
                ci.schedule->push_back({suid, rem});
            }
            std::ranges::sort(*ci.schedule, {}, &ItemIntervalState::uid);
        }
        img.items.push_back(std::move(ci));
    }

    const std::size_t jb_n = r.count(5);
    check_wire();
    img.jobs.reserve(jb_n);
    for (std::size_t i = 0; i < jb_n; ++i) {
        const Identity jid = r.safe_int(true);
        const Identity owner = r.safe_int(true);
        const Uid rec = r.uid();
        const std::uint64_t dur = r.safe_int(false);
        const std::uint64_t rem = r.safe_int(false);
        check_wire();
        img.jobs.push_back({jid, owner, rec, dur, rem});
    }

    if (flags & 32U) {
        const std::size_t an = r.count(3);
        check_wire();
        img.atmospheres.emplace();
        img.atmospheres->reserve(an);
        for (std::size_t i = 0; i < an; ++i) {
            const Identity space_id = r.safe_int(true);
            const Uid target_uid = r.uid();
            const bool has_transition = r.read_bool();
            std::optional<AtmosphereTransitionState> transition;
            if (has_transition) {
                const Uid from_uid = r.uid();
                const auto duration_ms = r.safe_int(false);
                const auto elapsed_ms = r.safe_int(false);
                if (std::max(duration_ms, elapsed_ms) > std::numeric_limits<std::uint32_t>::max()) {
                    semantic_bad = true;
                } else {
                    transition = AtmosphereTransitionState{
                        from_uid, static_cast<std::uint32_t>(duration_ms), static_cast<std::uint32_t>(elapsed_ms),
                    };
                }
            }
            check_wire();
            img.atmospheres->push_back({space_id, target_uid, transition});
        }
        std::stable_sort(
            img.atmospheres->begin(),
            img.atmospheres->end(),
            [](const AtmosphereState &first, const AtmosphereState &second) {
                const bool first_is_index = first.space_id < UINT32_MAX;
                const bool second_is_index = second.space_id < UINT32_MAX;
                return first_is_index != second_is_index ? first_is_index
                                                         : (first_is_index && first.space_id < second.space_id);
            }
        );
    }

    r.require_complete();
    if (semantic_bad) malformed_checkpoint();

    validate_world_state(img, cfg);
    auto check_issued = [&](Identity id) {
        if (id == 0 || id > cursor) malformed_checkpoint();
    };
    for (const auto &sp : img.spaces) check_issued(sp.id);
    for (const auto &it : img.items) {
        check_issued(it.id);
        check_issued(it.revision);
        if (it.hold) check_issued(it.hold);
    }
    for (const auto &jb : img.jobs) check_issued(jb.id);
    return {std::move(img), cursor, seq, words};
}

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
