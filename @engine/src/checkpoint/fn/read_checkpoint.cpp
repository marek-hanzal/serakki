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

} // namespace

Checkpoint read_checkpoint(neon::Skb3Reader &reader, const neon::Config &config) {
    auto throw_if_read_failed = [&]() {
        if (reader.failed()) reader.require_complete();
    };
    const auto sequence = reader.safe_int(false);
    const auto identity_cursor = reader.safe_int(false);
    RandomService::Words random_words{};
    bool random_word_out_of_range = false;
    for (std::uint32_t word_index = 0; word_index < 4; ++word_index) {
        const auto encoded_word = reader.safe_int(false);
        if (encoded_word > std::numeric_limits<RandomService::Word>::max()) random_word_out_of_range = true;
        random_words[word_index] = static_cast<RandomService::Word>(encoded_word);
    }

    WorldState world_state{};
    const std::uint8_t world_flags = reader.flags(0x1FU);
    throw_if_read_failed();
    world_state.cheats_ever_enabled = (world_flags & 1U) != 0;
    world_state.speed_up = (world_flags & 2U) != 0;
    const auto time_of_day_ms = reader.safe_int(false);
    world_state.current_space = reader.safe_int(false);
    if (world_flags & 4U) world_state.previous_space = reader.safe_int(true);
    if (world_flags & 8U) world_state.playlist_uid = reader.uid();
    throw_if_read_failed();

    const std::size_t space_count = reader.count(4);
    throw_if_read_failed();
    world_state.spaces.reserve(space_count);
    for (std::size_t space_index = 0; space_index < space_count; ++space_index) {
        const Identity space_id = reader.safe_int(true);
        const Identity owner_item_id = reader.safe_int(false);
        const Uid creating_definition_uid = reader.uid();
        const Uid active_definition_uid = reader.uid();
        throw_if_read_failed();
        world_state.spaces.push_back({space_id, owner_item_id, creating_definition_uid, active_definition_uid});
    }

    bool has_invalid_numeric_value =
        random_word_out_of_range || ((random_words[0] | random_words[1] | random_words[2] | random_words[3]) == 0);
    const auto time_of_day = Clock::admit_integer(time_of_day_ms);
    if (!time_of_day)
        has_invalid_numeric_value = true;
    else
        world_state.time = *time_of_day;

    const std::size_t item_count = reader.count(7);
    throw_if_read_failed();
    world_state.items.reserve(item_count);
    for (std::size_t item_index = 0; item_index < item_count; ++item_index) {
        ItemState item{};
        item.id = reader.safe_int(true);
        item.revision = reader.safe_int(true);
        const std::uint8_t item_flags = reader.flags(7U);
        if (item_flags & 1U) item.hold = reader.safe_int(true);
        item.def_uid = reader.uid();
        item.location = reader.read_loc();
        throw_if_read_failed();
        if (item_flags & 2U) {
            const std::size_t counter_count = reader.count(3);
            throw_if_read_failed();
            item.counters.emplace();
            item.counters->reserve(counter_count);
            for (std::size_t counter_index = 0; counter_index < counter_count; ++counter_index) {
                const Uid counter_uid = reader.uid();
                const std::uint8_t counter_flags = reader.flags(3U);
                const auto counter_value = CounterVal::admit_integer(reader.zigzag());
                CounterState counter_state{counter_value.value_or(CounterVal{}), {}};
                if (!counter_value) has_invalid_numeric_value = true;
                if (counter_flags & 1U) {
                    const auto minimum = CounterVal::admit_integer(reader.zigzag());
                    if (!minimum)
                        has_invalid_numeric_value = true;
                    else {
                        counter_state.bounds.min_u = minimum->units;
                        counter_state.bounds.mask |= CounterBounds::kHasMin;
                    }
                }
                if (counter_flags & 2U) {
                    const auto maximum = CounterVal::admit_integer(reader.zigzag());
                    if (!maximum)
                        has_invalid_numeric_value = true;
                    else {
                        counter_state.bounds.max_u = maximum->units;
                        counter_state.bounds.mask |= CounterBounds::kHasMax;
                    }
                }
                throw_if_read_failed();
                if (!counter_state.bounds.admits(counter_state.value)) has_invalid_numeric_value = true;
                item.counters->push_back({counter_uid, counter_state});
            }
            std::ranges::sort(*item.counters, {}, &ItemCounterState::uid);
        }
        if (item_flags & 4U) {
            const std::size_t interval_count = reader.count(2);
            throw_if_read_failed();
            item.schedule.emplace();
            item.schedule->reserve(interval_count);
            for (std::size_t interval_index = 0; interval_index < interval_count; ++interval_index) {
                const Uid interval_uid = reader.uid();
                const std::uint64_t remaining_ms = reader.safe_int(false);
                throw_if_read_failed();
                item.schedule->push_back({interval_uid, remaining_ms});
            }
            std::ranges::sort(*item.schedule, {}, &ItemIntervalState::uid);
        }
        world_state.items.push_back(std::move(item));
    }

    const std::size_t job_count = reader.count(5);
    throw_if_read_failed();
    world_state.jobs.reserve(job_count);
    for (std::size_t job_index = 0; job_index < job_count; ++job_index) {
        const Identity job_id = reader.safe_int(true);
        const Identity owner_item_id = reader.safe_int(true);
        const Uid recipe_uid = reader.uid();
        const std::uint64_t duration_ms = reader.safe_int(false);
        const std::uint64_t remaining_ms = reader.safe_int(false);
        throw_if_read_failed();
        world_state.jobs.push_back({job_id, owner_item_id, recipe_uid, duration_ms, remaining_ms});
    }

    if (world_flags & 16U) {
        const std::size_t atmosphere_count = reader.count(3);
        throw_if_read_failed();
        world_state.atmospheres.emplace();
        world_state.atmospheres->reserve(atmosphere_count);
        for (std::size_t atmosphere_index = 0; atmosphere_index < atmosphere_count; ++atmosphere_index) {
            const Identity space_id = reader.safe_int(true);
            const Uid target_atmosphere_uid = reader.uid();
            const bool has_transition = reader.read_bool();
            std::optional<AtmosphereTransitionState> transition;
            if (has_transition) {
                const Uid source_atmosphere_uid = reader.uid();
                const auto duration_ms = reader.safe_int(false);
                const auto elapsed_ms = reader.safe_int(false);
                if (std::max(duration_ms, elapsed_ms) > std::numeric_limits<std::uint32_t>::max()) {
                    has_invalid_numeric_value = true;
                } else {
                    transition = AtmosphereTransitionState{
                        source_atmosphere_uid,
                        static_cast<std::uint32_t>(duration_ms),
                        static_cast<std::uint32_t>(elapsed_ms),
                    };
                }
            }
            throw_if_read_failed();
            world_state.atmospheres->push_back({space_id, target_atmosphere_uid, transition});
        }
        std::stable_sort(
            world_state.atmospheres->begin(),
            world_state.atmospheres->end(),
            [](const AtmosphereState &first, const AtmosphereState &second) {
                const bool first_is_index = first.space_id < UINT32_MAX;
                const bool second_is_index = second.space_id < UINT32_MAX;
                return first_is_index != second_is_index ? first_is_index
                                                         : (first_is_index && first.space_id < second.space_id);
            }
        );
    }

    reader.require_complete();
    if (has_invalid_numeric_value) {
        throw Failure(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
    }

    validate_world_state(world_state, config);
    auto check_issued_identity = [&](Identity identity) {
        if (identity == 0 || identity > identity_cursor) {
            throw Failure(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
        }
    };
    for (const auto &space : world_state.spaces) check_issued_identity(space.id);
    for (const auto &item : world_state.items) {
        check_issued_identity(item.id);
        check_issued_identity(item.revision);
        if (item.hold) check_issued_identity(item.hold);
    }
    for (const auto &job : world_state.jobs) check_issued_identity(job.id);
    return {std::move(world_state), identity_cursor, sequence, random_words};
}

} // namespace serakki::checkpoint
