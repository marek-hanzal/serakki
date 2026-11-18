#include "wire/service/world_encoding.hpp"
#include "catalog/service/catalog.hpp"
#include "wire/service/write_values.hpp"
#include "world/service/world.hpp"
#include <stdexcept>

namespace serakki {
    void append_world_state(BinaryReplyWriter &output, const WorldRead &read, CheckpointMode mode) {
        output.object(
            7U + (read.previous_space() ? 1U : 0U) + (read.playlist() ? 1U : 0U) +
            (read.has_atmosphere_map() ? 1U : 0U)
        );
        output.text("time");
        output.number_value(read.time().minutes());
        output.text("entrySeen");
        output.boolean_value(read.entry_seen());
        output.text("cheats");
        output.object(2);
        output.text("everEnabled");
        output.boolean_value(read.cheats_ever_enabled());
        output.text("speedUpGameplay");
        output.boolean_value(read.speed_up());
        output.text("currentSpace");
        output.integer_value(read.current_space());
        if (read.previous_space()) {
            output.text("previousSpace");
            output.integer_value(read.previous_space());
        }
        if (read.playlist()) {
            output.text("currentPlaylistUid");
            output.integer_value(read.playlist());
        }
        output.text("spaces");
        output.array(read.room_count());
        for (auto room = read.first_room(); room != no_slot; room = read.next_room(room))
            append_space(
                output,
                {read.room_id(room),
                 read.room_owner(room),
                 read.room_creating_definition(room),
                 read.catalog().space_at(read.room_active_definition(room)).uid}
            );
        output.text("items");
        output.array(read.item_count());
        for (auto handle = read.first_item(); handle.slot != no_slot;
             handle = read.next_item(handle))
            output.value_item(read, handle, mode);
        output.text("jobs");
        output.array(read.job_count());
        for (auto job = read.first_job(); job.slot != no_slot; job = read.next_job(job))
            append_job(output, read.job(job));
        if (read.has_atmosphere_map()) {
            // SKB2 needs the field count first. The World already owns the wire key order.
            const auto first = read.first_atmosphere();
            std::size_t count = 0;
            for (auto room = first; room != no_slot; room = read.next_atmosphere(room)) {
                ++count;
            }
            output.text("atmosphereBySpace");
            output.object(count);
            for (auto room = first; room != no_slot; room = read.next_atmosphere(room)) {
                const auto value = read.atmosphere(room);
                if (!value) {
                    throw std::logic_error("Atmosphere order points to an absent override.");
                }
                output.numeric_key(value->space);
                append_atmosphere(output, *value);
            }
        }
    }
} // namespace serakki
