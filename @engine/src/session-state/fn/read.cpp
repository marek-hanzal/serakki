#include "session-state/fn/read.hpp"

#include "atmosphere-state/fn/read.hpp"
#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/fn/read.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/fn/read.hpp"
#include "job-state/schema/job_state.hpp"
#include "session-state/schema/state.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"
#include "space-state/schema/space_state.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::session::state::skb3 {

    namespace wire = serakki::skb3;

    namespace {

        using serakki::atmosphere::state::AtmosphereState;
        using serakki::atmosphere::state::AtmosphereTransitionState;
        using serakki::identity::Identity;
        using serakki::uid::Uid;

    } // namespace

    State read(serakki::skb3::Reader &reader, bool &invalid_numbers) {
        auto throw_if_read_failed = [&]() {
            if (reader.failed) {
                wire::reader::require_complete(reader);
            }
        };
        State runtime_state{};
        const std::uint8_t state_flags = wire::reader::flags(reader, 0x07U);
        throw_if_read_failed();
        const auto time_of_day_ms = wire::reader::safe_int(reader, false);
        runtime_state.current_space = wire::reader::safe_int(reader, false);
        if (state_flags & 1U) {
            runtime_state.previous_space = wire::reader::safe_int(reader, true);
        }
        if (state_flags & 2U) {
            runtime_state.playlist_uid = wire::reader::uid(reader);
        }
        throw_if_read_failed();

        const std::size_t space_count = wire::reader::count(reader, 4);
        throw_if_read_failed();
        runtime_state.spaces.reserve(space_count);
        for (std::size_t space_index = 0; space_index < space_count; ++space_index) {
            const Identity space_id = wire::reader::safe_int(reader, true);
            const Identity owner_item_id = wire::reader::safe_int(reader, false);
            const Uid creating_definition_uid = wire::reader::uid(reader);
            const Uid active_definition_uid = wire::reader::uid(reader);
            throw_if_read_failed();
            runtime_state.spaces.push_back({space_id, owner_item_id, creating_definition_uid, active_definition_uid});
        }

        const auto time_of_day = serakki::clock::admit(time_of_day_ms);
        if (!time_of_day) {
            invalid_numbers = true;
        } else {
            runtime_state.time = *time_of_day;
        }

        const std::size_t item_count = wire::reader::count(reader, 7);
        throw_if_read_failed();
        runtime_state.items.reserve(item_count);
        for (std::size_t item_index = 0; item_index < item_count; ++item_index) {
            runtime_state.items.push_back(serakki::item::state::skb3::read(reader, invalid_numbers));
        }

        const std::size_t job_count = wire::reader::count(reader, 5);
        throw_if_read_failed();
        runtime_state.jobs.reserve(job_count);
        for (std::size_t job_index = 0; job_index < job_count; ++job_index) {
            runtime_state.jobs.push_back(serakki::job::state::skb3::read(reader));
        }

        if (state_flags & 4U) {
            const std::size_t atmosphere_count = wire::reader::count(reader, 3);
            throw_if_read_failed();
            runtime_state.atmospheres.emplace();
            runtime_state.atmospheres->reserve(atmosphere_count);
            for (std::size_t atmosphere_index = 0; atmosphere_index < atmosphere_count; ++atmosphere_index) {
                const Identity space_id = wire::reader::safe_int(reader, true);
                const Uid target_atmosphere_uid = wire::reader::uid(reader);
                const bool has_transition = wire::reader::boolean(reader);
                std::optional<AtmosphereTransitionState> transition;
                if (has_transition) {
                    transition = serakki::atmosphere::state::skb3::read(reader, invalid_numbers);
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

} // namespace serakki::session::state::skb3
