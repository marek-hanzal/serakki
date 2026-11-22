#include "checkpoint/fn/read_checkpoint.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "protocol/skb3_reader.hpp"
#include "random/service/random_service.hpp"
#include "space-state/schema/space_state.hpp"
#include "uid/schema/uid.hpp"
#include "world-state/fn/validate_world_state.hpp"
#include "world-state/schema/world_state.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace serakki::checkpoint {

namespace {

using neon::Clock;
using neon::CounterBounds;
using neon::CounterVal;
using neon::Failure;
using neon::WireErrorCode;
using serakki::atmosphere::state::AtmosphereState;
using serakki::atmosphere::state::AtmosphereTransitionState;
using serakki::counter::state::CounterState;
using serakki::identity::Identity;
using serakki::item::state::ItemCounterState;
using serakki::item::state::ItemIntervalState;
using serakki::item::state::ItemState;
using serakki::random::RandomService;
using serakki::uid::Uid;
using serakki::world::state::WorldState;
using serakki::world::state::validate_world_state;

[[noreturn]] void malformed_checkpoint() {
    throw Failure(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
}

} // namespace

Checkpoint read_checkpoint(neon::Skb3Reader &r, const neon::Config &cfg) {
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

} // namespace serakki::checkpoint
