#include "world/service/world.hpp"

#include "catalog/service/catalog.hpp"
#include "world_admission/service/world_admission.hpp"

#include <algorithm>
#include <stdexcept>

namespace serakki {
    World::World(const AdmittedWorld &admitted, IdentityIssuer &issuer)
        : World(admitted.catalog(), issuer, EmptyWorldTag{}) {
        import(admitted);
    }

    void World::import(const AdmittedWorld &admitted) {
        const auto &image = admitted.values();
        const auto issued = [&](Identity id) {
            if (!id || id > issuer_.cursor())
                throw std::invalid_argument("Admitted World exceeds its bound identity cursor.");
        };
        for (const auto &space : image.spaces)
            issued(space.id);
        for (const auto &item : image.items) {
            issued(item.id);
            issued(item.revision);
            if (item.hold)
                issued(item.hold);
        }
        for (const auto &job : image.jobs)
            issued(job.id);
        if (image.spaces.size() > no_slot || image.items.size() > no_slot ||
            image.jobs.size() > no_slot)
            throw std::bad_alloc();

        Header header;
        header.clock = image.time;
        header.current = image.current;
        header.previous = image.previous;
        header.playlist = image.playlist;
        header.entry_seen = image.entry_seen;
        header.cheats_ever_enabled = image.cheats_ever_enabled;
        header.speed_up = image.speed_up;
        header.has_atmosphere = image.atmospheres.has_value();
        header.room_slots = static_cast<PhysicalSlot>(image.spaces.size());
        header.item_slots = static_cast<PhysicalSlot>(image.items.size());
        header.rooms = image.spaces.size();
        header.items = image.items.size();
        header.next_order_key = image.items.size();
        if (!image.spaces.empty()) {
            header.room_head = 0;
            header.room_tail = header.room_slots - 1;
        }
        if (!image.items.empty()) {
            header.item_head = 0;
            header.item_tail = header.item_slots - 1;
        }
        header_.write(0) = header;
        // Each Space has an ID and an address, each Item and Job an ID. Population
        // keys depend on room contents and grow through ordinary insertion.
        if (header.rooms != 0) {
            reserve_index(2 * header.rooms + header.items + image.jobs.size());
        }
        for (PhysicalSlot slot = 0; slot < image.spaces.size(); ++slot) {
            const auto &space = image.spaces[slot];
            room_ids_.write(slot) = {space.id, space.owner, catalog_.space_slot(space.creating)};
            RoomState state;
            state.active = catalog_.space_slot(space.active);
            state.order = {slot ? slot - 1 : no_slot,
                           slot + 1 < image.spaces.size() ? slot + 1 : no_slot};
            room_state_.write(slot) = state;
            index_insert({space.id, 0}, slot, LookupRole::room);
            index_insert(space_address(space.owner, space.creating), slot, LookupRole::address);
        }
        std::vector<const NamedCounter *> counter_order;
        for (PhysicalSlot slot = 0; slot < image.items.size(); ++slot) {
            const auto &item = image.items[slot];
            const auto definition_slot = catalog_.item_slot(item.definition);
            const auto room = exact_room(item.location.space);
            identities_.write(slot) = {item.id, definition_slot, 1};
            locations_.write(slot) = {room,
                                      static_cast<std::uint8_t>(item.location.x),
                                      static_cast<std::uint8_t>(item.location.y)};
            revisions_.write(slot) = item.revision;
            holds_.write(slot) = item.hold;
            ownership_.write(slot) = {};
            item_order_.write(slot) = {slot ? slot - 1 : no_slot,
                                       slot + 1 < image.items.size() ? slot + 1 : no_slot};
            order_keys_.write(slot) = slot;
            index_insert({item.id, 0}, slot, LookupRole::item);
            link_item(slot, room);
            change_global_population(definition_slot, true);
            if (item.counters) {
                ownership_.write(slot).presence |= ItemOwnership::counters;
                counter_order.clear();
                for (const auto &counter : *item.counters)
                    counter_order.push_back(&counter);
                std::ranges::sort(counter_order, {}, [](const NamedCounter *counter) {
                    return counter->uid;
                });
                for (const auto *counter : counter_order)
                    write_counter(slot, catalog_.counter_slot(counter->uid), counter->state);
            }
            if (item.schedule) {
                ownership_.write(slot).presence |= ItemOwnership::schedule;
                const auto count = catalog_.item_at(definition_slot).interval_receipts.size();
                for (const auto &phase : *item.schedule) {
                    CatalogSlot first = 0;
                    auto last = static_cast<CatalogSlot>(count);
                    while (first < last) {
                        const auto middle = first + (last - first) / 2;
                        const auto &timer = catalog_.interval_at_receipt(definition_slot, middle);
                        if (timer.uid.value() < phase.uid)
                            first = middle + 1;
                        else
                            last = middle;
                    }
                    if (first == count)
                        throw std::logic_error("Admitted schedule lost its compiled receipt.");
                    const auto &timer = catalog_.interval_at_receipt(definition_slot, first);
                    timers_.at(timer.receipt_slot).deadlines.write(slot) = phase.remaining_ms;
                }
            }
        }
        // Room ownership is linked only after every arbitrary saved Item ID resolves.
        for (PhysicalSlot room = 0; room < image.spaces.size(); ++room) {
            const auto owner_id = room_ids_.at(room).owner;
            if (!owner_id)
                continue;
            const auto owner = read().find_item(owner_id);
            if (!owner)
                throw std::logic_error("Admitted Inventory lost its Item owner.");
            const auto tail = ownership_.at(owner->slot).room_tail;
            room_state_.write(room).owned_order = {tail, no_slot};
            if (tail == no_slot)
                ownership_.write(owner->slot).room_head = room;
            else
                room_state_.write(tail).owned_order.next = room;
            ownership_.write(owner->slot).room_tail = room;
        }
        std::vector<JobHandle> conditional;
        for (const auto &value : image.jobs) {
            const auto handle = install_job(value);
            if (job_bodies_.at(handle.slot).conditional)
                conditional.push_back(handle);
        }
        std::ranges::sort(conditional, {}, &JobHandle::id);
        for (const auto handle : conditional)
            link_conditional_job(handle.slot);
        if (image.atmospheres)
            for (const auto &value : *image.atmospheres)
                install_atmosphere(exact_room(value.space), value);
        initialize_timer_agendas();
    }
} // namespace serakki
