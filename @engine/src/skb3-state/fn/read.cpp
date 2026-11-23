#include "skb3-state/fn/read.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/contains.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "runtime-state/schema/state.hpp"
#include "space-state/schema/space_state.hpp"
#include "uid/schema/uid.hpp"
#include "skb3-location/fn/read.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <optional>
#include <utility>
#include <vector>

namespace serakki::skb3::state {

namespace {

using serakki::atmosphere::state::AtmosphereState;
using serakki::atmosphere::state::AtmosphereTransitionState;
using serakki::counter::state::CounterState;
using serakki::identity::Identity;
using serakki::item::state::ItemCounterState;
using serakki::item::state::ItemIntervalState;
using serakki::item::state::ItemState;
using serakki::uid::Uid;
using serakki::runtime::state::State;

} // namespace

State read(Reader &reader, bool &invalid_numbers) {
    auto throw_if_read_failed = [&]() {
        if (reader.failed) reader::require_complete(reader);
    };
    State runtime_state{};
    const std::uint8_t state_flags = reader::flags(reader, 0x07U);
    throw_if_read_failed();
    const auto time_of_day_ms = reader::safe_int(reader, false);
    runtime_state.current_space = reader::safe_int(reader, false);
    if (state_flags & 1U) runtime_state.previous_space = reader::safe_int(reader, true);
    if (state_flags & 2U) runtime_state.playlist_uid = reader::uid(reader);
    throw_if_read_failed();

    const std::size_t space_count = reader::count(reader, 4);
    throw_if_read_failed();
    runtime_state.spaces.reserve(space_count);
    for (std::size_t space_index = 0; space_index < space_count; ++space_index) {
        const Identity space_id = reader::safe_int(reader, true);
        const Identity owner_item_id = reader::safe_int(reader, false);
        const Uid creating_definition_uid = reader::uid(reader);
        const Uid active_definition_uid = reader::uid(reader);
        throw_if_read_failed();
        runtime_state.spaces.push_back({space_id, owner_item_id, creating_definition_uid, active_definition_uid});
    }

    const auto time_of_day = serakki::clock::admit(time_of_day_ms);
    if (!time_of_day)
        invalid_numbers = true;
    else
        runtime_state.time = *time_of_day;

    const std::size_t item_count = reader::count(reader, 7);
    throw_if_read_failed();
    runtime_state.items.reserve(item_count);
    for (std::size_t item_index = 0; item_index < item_count; ++item_index) {
        ItemState item{};
        item.id = reader::safe_int(reader, true);
        item.revision = reader::safe_int(reader, true);
        const std::uint8_t item_flags = reader::flags(reader, 7U);
        if (item_flags & 1U) item.hold = reader::safe_int(reader, true);
        item.def_uid = reader::uid(reader);
        item.location = location::read(reader);
        throw_if_read_failed();
        if (item_flags & 2U) {
            const std::size_t counter_count = reader::count(reader, 3);
            throw_if_read_failed();
            item.counters.emplace();
            item.counters->reserve(counter_count);
            for (std::size_t counter_index = 0; counter_index < counter_count; ++counter_index) {
                const Uid counter_uid = reader::uid(reader);
                const std::uint8_t counter_flags = reader::flags(reader, 3U);
                const auto counter_value = serakki::counter::admit(reader::zigzag(reader));
                CounterState counter_state{counter_value.value_or(serakki::counter::Value{}), {}};
                if (!counter_value) invalid_numbers = true;
                if (counter_flags & 1U) {
                    const auto minimum = serakki::counter::admit(reader::zigzag(reader));
                    if (!minimum)
                        invalid_numbers = true;
                    else {
                        counter_state.bounds.minimum = minimum->units;
                        counter_state.bounds.mask |= serakki::counter::kHasMin;
                    }
                }
                if (counter_flags & 2U) {
                    const auto maximum = serakki::counter::admit(reader::zigzag(reader));
                    if (!maximum)
                        invalid_numbers = true;
                    else {
                        counter_state.bounds.maximum = maximum->units;
                        counter_state.bounds.mask |= serakki::counter::kHasMax;
                    }
                }
                throw_if_read_failed();
                if (!serakki::counter::contains(counter_state.bounds, counter_state.value)) invalid_numbers = true;
                item.counters->push_back({counter_uid, counter_state});
            }
            std::ranges::sort(*item.counters, {}, &ItemCounterState::uid);
        }
        if (item_flags & 4U) {
            const std::size_t interval_count = reader::count(reader, 2);
            throw_if_read_failed();
            item.schedule.emplace();
            item.schedule->reserve(interval_count);
            for (std::size_t interval_index = 0; interval_index < interval_count; ++interval_index) {
                const Uid interval_uid = reader::uid(reader);
                const std::uint64_t remaining_ms = reader::safe_int(reader, false);
                throw_if_read_failed();
                item.schedule->push_back({interval_uid, remaining_ms});
            }
            std::ranges::sort(*item.schedule, {}, &ItemIntervalState::uid);
        }
        runtime_state.items.push_back(std::move(item));
    }

    const std::size_t job_count = reader::count(reader, 5);
    throw_if_read_failed();
    runtime_state.jobs.reserve(job_count);
    for (std::size_t job_index = 0; job_index < job_count; ++job_index) {
        const Identity job_id = reader::safe_int(reader, true);
        const Identity owner_item_id = reader::safe_int(reader, true);
        const Uid recipe_uid = reader::uid(reader);
        const std::uint64_t duration_ms = reader::safe_int(reader, false);
        const std::uint64_t remaining_ms = reader::safe_int(reader, false);
        throw_if_read_failed();
        runtime_state.jobs.push_back({job_id, owner_item_id, recipe_uid, duration_ms, remaining_ms});
    }

    if (state_flags & 4U) {
        const std::size_t atmosphere_count = reader::count(reader, 3);
        throw_if_read_failed();
        runtime_state.atmospheres.emplace();
        runtime_state.atmospheres->reserve(atmosphere_count);
        for (std::size_t atmosphere_index = 0; atmosphere_index < atmosphere_count; ++atmosphere_index) {
            const Identity space_id = reader::safe_int(reader, true);
            const Uid target_atmosphere_uid = reader::uid(reader);
            const bool has_transition = reader::boolean(reader);
            std::optional<AtmosphereTransitionState> transition;
            if (has_transition) {
                const Uid source_atmosphere_uid = reader::uid(reader);
                const auto duration_ms = reader::safe_int(reader, false);
                const auto elapsed_ms = reader::safe_int(reader, false);
                if (std::max(duration_ms, elapsed_ms) > std::numeric_limits<std::uint32_t>::max()) {
                    invalid_numbers = true;
                } else {
                    transition = AtmosphereTransitionState{
                        source_atmosphere_uid,
                        static_cast<std::uint32_t>(duration_ms),
                        static_cast<std::uint32_t>(elapsed_ms),
                    };
                }
            }
            throw_if_read_failed();
            runtime_state.atmospheres->push_back({space_id, target_atmosphere_uid, transition});
        }
        std::stable_sort(
            runtime_state.atmospheres->begin(),
            runtime_state.atmospheres->end(),
            [](const AtmosphereState &first, const AtmosphereState &second) {
                const bool first_is_index = first.space_id < UINT32_MAX;
                const bool second_is_index = second.space_id < UINT32_MAX;
                return first_is_index != second_is_index ? first_is_index
                                                         : (first_is_index && first.space_id < second.space_id);
            }
        );
    }

    return runtime_state;
}

}
