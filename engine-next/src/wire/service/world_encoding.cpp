#include "wire/service/world_encoding.hpp"
#include "catalog/service/catalog.hpp"
#include "wire/service/write_values.hpp"
#include <algorithm>
#include <stdexcept>
#include <utility>

namespace serakki::next {
void WorldEncoding::item(JsonBytes &output, const WorldRead &read, ItemHandle handle) {
    if (!read.live(handle))
        throw std::logic_error("A stale Item cannot be encoded as live state.");
    const auto &world = read.world_;
    const auto &identity = read.at(world.identities_, handle.slot);
    output.raw("{\"id\":");
    output.integer(identity.id);
    output.raw(",\"revision\":");
    output.integer(read.at(world.revisions_, handle.slot));
    const auto hold = read.at(world.holds_, handle.slot);
    if (hold) {
        output.raw(",\"itemHoldId\":");
        output.integer(hold);
    }
    output.raw(",\"itemUid\":");
    output.integer(world.catalog_.item_at(identity.definition).uid);
    output.raw(",\"location\":");
    const auto location = read.at(world.locations_, handle.slot);
    append_location(output, {read.room_id(location.room), location.x, location.y});
    const auto &owned = read.at(world.ownership_, handle.slot);
    if (owned.presence & World::ItemOwnership::counters) {
        output.raw(",\"counters\":{");
        auto member = owned.counter_head;
        bool separator = false;
        while (member != no_slot) {
            const auto row = read.at(world.counter_members_, member);
            if (separator)
                output.character(',');
            separator = true;
            output.character('"');
            output.integer(row.uid);
            output.raw("\":");
            if (row.counter == missing_catalog_slot) {
                append_counter(output, read.at(world.foreign_counters_, member));
            } else {
                const auto &column = world.counters_[row.counter];
                append_counter(output, {read.at(column.values, handle.slot),
                                        read.at(column.bounds, handle.slot)});
            }
            member = row.next;
        }
        output.character('}');
    }
    if (owned.presence & World::ItemOwnership::schedule) {
        output.raw(",\"schedule\":{");
        const auto &definition = world.catalog_.item_at(identity.definition);
        for (std::size_t i = 0; i < definition.interval_receipts.size(); ++i) {
            if (i)
                output.character(',');
            const auto ordinal = static_cast<CatalogSlot>(i);
            const auto &interval = world.catalog_.interval_at_receipt(identity.definition, ordinal);
            if (!interval.uid)
                throw std::logic_error("An admitted timer has no UID.");
            output.character('"');
            output.integer(*interval.uid);
            output.raw("\":{\"remainingMs\":");
            output.integer(read.timer_remaining(handle, ordinal));
            output.character('}');
        }
        output.character('}');
    }
    output.character('}');
}

void WorldEncoding::state(JsonBytes &output, const WorldRead &read) {
    atmosphere_order_.clear();
    struct ClearScratch {
        std::vector<AtmosphereKey> &values;
        ~ClearScratch() { values.clear(); }
    } clear_scratch{atmosphere_order_};
    output.raw("{\"time\":");
    output.number(read.time().minutes());
    output.raw(",\"entrySeen\":");
    output.boolean(read.entry_seen());
    output.raw(",\"cheats\":{\"everEnabled\":");
    output.boolean(read.cheats_ever_enabled());
    output.raw(",\"speedUpGameplay\":");
    output.boolean(read.speed_up());
    output.raw("},\"currentSpace\":");
    output.integer(read.current_space());
    if (read.previous_space()) {
        output.raw(",\"previousSpace\":");
        output.integer(read.previous_space());
    }
    if (read.playlist()) {
        output.raw(",\"currentPlaylistUid\":");
        output.integer(read.playlist());
    }
    output.raw(",\"spaces\":[");
    bool separator = false;
    for (auto room = read.first_room(); room != no_slot; room = read.next_room(room)) {
        if (separator)
            output.character(',');
        separator = true;
        append_space(output, {read.room_id(room), read.room_owner(room),
                              read.room_creating_definition(room),
                              read.catalog().space_at(read.room_active_definition(room)).uid});
    }
    output.raw("],\"items\":[");
    separator = false;
    for (auto handle = read.first_item(); handle.slot != no_slot; handle = read.next_item(handle)) {
        if (separator)
            output.character(',');
        separator = true;
        item(output, read, handle);
    }
    output.raw("],\"jobs\":[");
    separator = false;
    for (auto job = read.first_job(); job.slot != no_slot; job = read.next_job(job)) {
        if (separator)
            output.character(',');
        separator = true;
        append_job(output, read.job(job));
    }
    output.character(']');
    if (read.has_atmosphere_map()) {
        for (auto room = read.first_atmosphere(); room != no_slot;
             room = read.next_atmosphere(room))
            atmosphere_order_.push_back({read.room_id(room), room, atmosphere_order_.size()});
        std::ranges::sort(atmosphere_order_, [](const auto &left, const auto &right) {
            const auto key = [](const auto &value) {
                const bool ordinary = value.id >= UINT32_MAX;
                return std::pair{ordinary,
                                 ordinary ? static_cast<std::uint64_t>(value.insertion) : value.id};
            };
            return key(left) < key(right);
        });
        output.raw(",\"atmosphereBySpace\":{");
        separator = false;
        for (const auto &key : atmosphere_order_) {
            const auto value = read.atmosphere(key.room);
            if (!value)
                throw std::logic_error("Atmosphere order points to an absent override.");
            if (separator)
                output.character(',');
            separator = true;
            output.character('"');
            output.integer(key.id);
            output.raw("\":");
            append_atmosphere(output, *value);
        }
        output.character('}');
    }
    output.character('}');
}
} // namespace serakki::next
