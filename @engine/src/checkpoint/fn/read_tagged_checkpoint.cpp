// long-file: 287 lines; the tagged checkpoint reader checks SKB3 field shapes, decodes WorldState and validates the restored payload.
#include "checkpoint/fn/read_tagged_checkpoint.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "checkpoint/error/malformed_checkpoint.hpp"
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
#include "kernel/types.hpp"
#include "protocol/skb3_reader.hpp"
#include "random/service/random_service.hpp"
#include "space-state/schema/space_state.hpp"
#include "uid/schema/uid.hpp"
#include "world-state/fn/validate_world_state.hpp"
#include "world-state/schema/world_state.hpp"

#include <algorithm>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <functional>
#include <initializer_list> // IWYU pragma: keep
#include <limits>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <system_error>
#include <utility>
#include <vector>

namespace serakki::checkpoint {

using neon::Config;
using neon::Failure;
using neon::Skb3Val;
using neon::WireErrorCode;

namespace {

using neon::Clock;
using neon::CounterBounds;
using neon::CounterVal;
using neon::kMaxSafeInt;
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

void check_fields(Skb3Val v, std::initializer_list<std::string_view> allowed) {
    if (!v.is_object()) malformed_checkpoint();
    for (const auto f : v) {
        if (std::ranges::find(allowed, f.key()) == allowed.end()) malformed_checkpoint();
    }
}

double read_num(Skb3Val v) {
    if (!v.is_number()) malformed_checkpoint();
    const double d = v.as_number();
    if (!std::isfinite(d)) malformed_checkpoint();
    return d;
}

std::uint64_t read_int(Skb3Val v, bool allow_zero = true) {
    const double d = read_num(v);
    if (d < (allow_zero ? 0.0 : 1.0) || d > static_cast<double>(kMaxSafeInt) || std::trunc(d) != d)
        malformed_checkpoint();
    return static_cast<std::uint64_t>(d);
}

Uid read_def(Skb3Val v) {
    const auto n = read_int(v, false);
    if (n > std::numeric_limits<Uid>::max()) malformed_checkpoint();
    return static_cast<Uid>(n);
}

std::uint64_t read_key(std::string_view text, std::uint64_t max_v) {
    std::uint64_t out = 0;
    const auto [ptr, ec] = std::from_chars(text.data(), text.data() + text.size(), out);
    if (text.empty() || text.front() == '0' || ec != std::errc{} ||
        ptr != text.data() + text.size() || out == 0 || out > max_v)
        malformed_checkpoint();
    return out;
}

CounterVal read_cnum(Skb3Val v) {
    const auto r = CounterVal::admit(read_num(v));
    if (!r) malformed_checkpoint();
    return *r;
}

CounterState read_counter(Skb3Val v) {
    check_fields(v, {"value", "min", "max"});
    CounterState st{read_cnum(v.at("value")), {}};
    if (const auto mn = v.find("min")) {
        st.bounds.min_u = read_cnum(*mn).units;
        st.bounds.mask |= CounterBounds::kHasMin;
    }
    if (const auto mx = v.find("max")) {
        st.bounds.max_u = read_cnum(*mx).units;
        st.bounds.mask |= CounterBounds::kHasMax;
    }
    if (!st.bounds.admits(st.value)) malformed_checkpoint();
    return st;
}

WorldState decode_state(Skb3Val src) {
    check_fields(
        src,
        {"time",
         "entrySeen",
         "cheats",
         "currentSpace",
         "previousSpace",
         "currentPlaylistUid",
         "spaces",
         "items",
         "jobs",
         "atmosphereBySpace"}
    );
    WorldState img;
    const auto t = Clock::admit(read_num(src.at("time")));
    if (!t) malformed_checkpoint();
    img.time = *t;
    img.entry_seen = src.flag("entrySeen", false);
    const auto cheats = src.at("cheats");
    check_fields(cheats, {"everEnabled", "speedUpGameplay"});
    img.cheats_ever_enabled = cheats.at("everEnabled").as_bool();
    img.speed_up = cheats.at("speedUpGameplay").as_bool();
    img.current_space = read_int(src.at("currentSpace"));
    if (const auto prev = src.find("previousSpace")) img.previous_space = read_int(*prev, false);
    if (const auto pl = src.find("currentPlaylistUid")) img.playlist_uid = read_def(*pl);

    const auto sp_arr = src.at("spaces");
    if (!sp_arr.is_array()) malformed_checkpoint();
    img.spaces.reserve(sp_arr.size());
    for (const auto sv : sp_arr) {
        check_fields(sv, {"id", "ownerId", "creatingDef", "activeDef"});
        img.spaces.push_back(
            {read_int(sv.at("id"), false),
             read_int(sv.at("ownerId")),
             read_def(sv.at("creatingDef")),
             read_def(sv.at("activeDef"))}
        );
    }

    const auto it_arr = src.at("items");
    if (!it_arr.is_array()) malformed_checkpoint();
    img.items.reserve(it_arr.size());
    for (const auto iv : it_arr) {
        check_fields(iv, {"id", "revision", "itemHoldId", "itemUid", "location", "counters", "schedule"});
        ItemState ci{};
        ci.id = read_int(iv.at("id"), false);
        ci.revision = read_int(iv.at("revision"), false);
        if (const auto h = iv.find("itemHoldId")) ci.hold = read_int(*h, false);
        ci.def_uid = read_def(iv.at("itemUid"));
        const auto loc = iv.at("location");
        check_fields(loc, {"space", "position"});
        ci.location.space = read_int(loc.at("space"), false);
        const auto pos = loc.at("position");
        check_fields(pos, {"x", "y"});
        ci.location.x = read_int(pos.at("x"));
        ci.location.y = read_int(pos.at("y"));
        if (const auto cs = iv.find("counters")) {
            if (!cs->is_object()) malformed_checkpoint();
            ci.counters.emplace();
            ci.counters->reserve(cs->size());
            for (const auto entry : *cs) {
                ci.counters->push_back(
                    {static_cast<Uid>(read_key(entry.key(), UINT32_MAX)), read_counter(entry)}
                );
            }
            std::ranges::sort(*ci.counters, {}, &ItemCounterState::uid);
        }
        if (const auto sc = iv.find("schedule")) {
            if (!sc->is_object()) malformed_checkpoint();
            ci.schedule.emplace();
            ci.schedule->reserve(sc->size());
            for (const auto entry : *sc) {
                check_fields(entry, {"remainingMs"});
                ci.schedule->push_back(
                    {static_cast<Uid>(read_key(entry.key(), UINT32_MAX)),
                     read_int(entry.at("remainingMs"))}
                );
            }
            std::ranges::sort(*ci.schedule, {}, &ItemIntervalState::uid);
        }
        img.items.push_back(std::move(ci));
    }

    const auto jb_arr = src.at("jobs");
    if (!jb_arr.is_array()) malformed_checkpoint();
    img.jobs.reserve(jb_arr.size());
    for (const auto jv : jb_arr) {
        check_fields(jv, {"id", "ownerItemId", "productionUid", "durationMs", "remainingMs"});
        img.jobs.push_back(
            {read_int(jv.at("id"), false),
             read_int(jv.at("ownerItemId"), false),
             read_def(jv.at("productionUid")),
             read_int(jv.at("durationMs")),
             read_int(jv.at("remainingMs"))}
        );
    }

    if (const auto at = src.find("atmosphereBySpace")) {
        if (!at->is_object()) malformed_checkpoint();
        img.atmospheres.emplace();
        img.atmospheres->reserve(at->size());
        for (const auto entry : *at) {
            check_fields(entry, {"atmosphereUid", "transition"});
            AtmosphereState atmosphere{read_key(entry.key(), kMaxSafeInt), read_def(entry.at("atmosphereUid")), {}};
            if (const auto transition = entry.find("transition")) {
                check_fields(*transition, {"fromAtmosphereUid", "duration", "elapsed"});
                atmosphere.transition = AtmosphereTransitionState{
                    read_def(transition->at("fromAtmosphereUid")),
                    read_num(transition->at("duration")),
                    read_num(transition->at("elapsed")),
                };
            }
            img.atmospheres->push_back(atmosphere);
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
    return img;
}

} // namespace

Checkpoint read_tagged_checkpoint(Skb3Val src, const Config &cfg) {
    try {
        check_fields(src, {"sequence", "identityCursor", "random", "state"});
        const auto seq = read_int(src.at("sequence"));
        const auto cursor = read_int(src.at("identityCursor"));
        const auto rnd = src.at("random");
        if (!rnd.is_array() || rnd.size() != 4) malformed_checkpoint();
        RandomService::Words words{};
        for (std::uint32_t i = 0; i < 4; ++i) {
            const auto encoded_word = read_int(rnd.elem(i));
            if (encoded_word > std::numeric_limits<RandomService::Word>::max()) malformed_checkpoint();
            words[i] = static_cast<RandomService::Word>(encoded_word);
        }
        (void)RandomService(words);
        WorldState img = decode_state(src.at("state"));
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
    } catch (const Failure &f) {
        if (f.wire_code() == WireErrorCode::invalid_message) malformed_checkpoint();
        throw;
    } catch (const std::invalid_argument &) {
        malformed_checkpoint();
    }
}

}
