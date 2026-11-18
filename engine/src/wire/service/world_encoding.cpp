#include "wire/service/world_encoding.hpp"
#include "catalog/service/catalog.hpp"
#include "wire/service/write_values.hpp"
#include <algorithm>
#include <stdexcept>
#include <utility>

namespace serakki {
    void WorldEncoding::state(BinaryReplyWriter &output, const WorldRead &read, CheckpointMode mode) {
        atmosphere_order_.clear();

        struct ClearScratch {
            std::vector<AtmosphereKey> &values;

            ~ClearScratch() {
                values.clear();
            }
        } clear_scratch{atmosphere_order_};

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
            for (auto room = read.first_atmosphere(); room != no_slot;
                 room = read.next_atmosphere(room))
                atmosphere_order_.push_back({read.room_id(room), room, atmosphere_order_.size()});
            std::ranges::sort(atmosphere_order_, [](const auto &left, const auto &right) {
                const auto key = [](const auto &value) {
                    const bool ordinary = value.id >= UINT32_MAX;
                    return std::pair{ordinary,
                                     ordinary ? static_cast<std::uint64_t>(value.insertion)
                                              : value.id};
                };
                return key(left) < key(right);
            });
            output.text("atmosphereBySpace");
            output.object(atmosphere_order_.size());
            for (const auto &key : atmosphere_order_) {
                const auto value = read.atmosphere(key.room);
                if (!value)
                    throw std::logic_error("Atmosphere order points to an absent override.");
                output.numeric_key(key.id);
                append_atmosphere(output, *value);
            }
        }
    }
} // namespace serakki
