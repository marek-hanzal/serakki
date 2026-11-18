#include "world/service/world.hpp"

#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"
#include "world_admission/service/world_admission.hpp"

#include <algorithm>
#include <bit>
#include <limits>
#include <stdexcept>
#include <utility>

namespace serakki {
    namespace {
        template <typename T> const T &initial_operand(const Prepared<T> &value) {
            if (!value)
                throw Failure(FailureCode::runtime, value.error().message);
            return *value;
        }
    } // namespace

    ItemHandle World::initial_item(
        CatalogReference reference,
        PhysicalSlot room,
        std::uint64_t x,
        std::uint64_t y
    ) {
        const auto id = issuer_.issue();
        if (!reference.found())
            throw Failure(
                FailureTag::item,
                {{FailureField::item_uid, reference.uid}},
                "Item definition is missing."
            );
        static_cast<void>(catalog_.item_at(reference.slot));
        const auto revision = issuer_.issue();
        if (x > UINT8_MAX || y > UINT8_MAX)
            throw Failure(
                FailureCode::runtime,
                "Fresh Item position exceeds admitted Board storage."
            );
        return append_birth(reference.slot, room, x, y, id, revision);
    }

    void World::write_initial_counter(
        PhysicalSlot item,
        CatalogReference counter,
        CounterReceipt value
    ) {
        if (counter.found()) {
            write_counter(item, counter.slot, value);
            return;
        }
        auto member = ownership_.at(item).counter_head;
        PhysicalSlot previous = no_slot;
        while (member != no_slot && counter_members_.at(member).uid < counter.uid) {
            previous = member;
            member = counter_members_.at(member).next;
        }
        if (member != no_slot && counter_members_.at(member).uid == counter.uid) {
            if (counter_members_.at(member).counter != missing_catalog_slot)
                throw std::logic_error("Initial Counter reference changed its catalogue binding.");
            foreign_counters_.write(member) = value;
            return;
        }
        const auto next = member;
        member = header_.at(0).free_counter;
        if (member == no_slot) {
            if (header_.at(0).counter_slots == no_slot)
                throw std::bad_alloc();
            member = header_.write(0).counter_slots++;
        } else
            header_.write(0).free_counter = counter_members_.at(member).next;
        counter_members_.write(member) = {missing_catalog_slot, next, counter.uid};
        foreign_counters_.write(member) = value;
        if (previous == no_slot)
            ownership_.write(item).counter_head = member;
        else
            counter_members_.write(previous).next = member;
        auto &owner = ownership_.write(item);
        if (next == no_slot)
            owner.counter_tail = member;
        ++owner.counter_count;
        owner.presence |= ItemOwnership::counters;
    }

    void World::mark_board_unsettled(PhysicalSlot room) {
        if (room_state_.at(room).unsettled)
            return;
        const auto tail = header_.at(0).unsettled_tail;
        room_state_.write(room).unsettled_order = {tail, no_slot};
        room_state_.write(room).unsettled = true;
        if (tail == no_slot)
            header_.write(0).unsettled_head = room;
        else
            room_state_.write(tail).unsettled_order.next = room;
        header_.write(0).unsettled_tail = room;
    }

    void World::unmark_board_unsettled(PhysicalSlot room) {
        if (!room_state_.at(room).unsettled)
            return;
        const auto links = room_state_.at(room).unsettled_order;
        if (links.previous == no_slot)
            header_.write(0).unsettled_head = links.next;
        else
            room_state_.write(links.previous).unsettled_order.next = links.next;
        if (links.next == no_slot)
            header_.write(0).unsettled_tail = links.previous;
        else
            room_state_.write(links.next).unsettled_order.previous = links.previous;
        room_state_.write(room).unsettled_order = {};
        room_state_.write(room).unsettled = false;
    }

    void World::clear_board_grid(PhysicalSlot room) {
        for (std::size_t y = 0; y < 64; ++y) {
            const auto row = static_cast<std::size_t>(room) * 64 + y;
            auto bits = occupied_.at(row);
            if (!bits)
                continue;
            while (bits) {
                const auto x = static_cast<std::size_t>(std::countr_zero(bits));
                bits &= bits - 1;
                grid_.write(static_cast<std::size_t>(room) * 4096 + y * 64 + x) = 0;
            }
            occupied_.write(row) = 0;
        }
    }

    void World::rebuild_board(PhysicalSlot room) {
        // Old trusted bits may remain after a Board becomes provisional. Final rows
        // are proved by trusted writers/certificates or deferred complete admission.
        clear_board_grid(room);
        for (auto item = room_state_.at(room).item_head; item != no_slot;
             item = board_order_.at(item).next) {
            const auto point = locations_.at(item);
            grid_.write(
                static_cast<std::size_t>(room) * 4096 + static_cast<std::size_t>(point.y) * 64 +
                point.x
            ) = item + 1;
            occupied_.write(static_cast<std::size_t>(room) * 64 + point.y) |= UINT64_C(1)
                                                                              << point.x;
        }
    }

    WorldImage World::construction_image() const {
        const auto header = header_.at(0);
        const auto view = read();
        WorldImage image;
        image.time = header.clock;
        image.entry_seen = header.entry_seen;
        image.cheats_ever_enabled = header.cheats_ever_enabled;
        image.speed_up = header.speed_up;
        image.current = header.current;
        image.previous = header.previous;
        image.playlist = header.playlist;

        std::size_t physical = 0;
        for (PhysicalSlot room = 0; room < header.room_slots; ++room)
            physical += static_cast<std::size_t>(room_ids_.at(room).id != 0);
        PhysicalSlot previous = no_slot;
        for (auto room = header.room_head; room != no_slot;
             room = room_state_.at(room).order.next) {
            if (room >= header.room_slots || !room_ids_.at(room).id ||
                image.spaces.size() >= physical || room_state_.at(room).order.previous != previous)
                throw std::logic_error("Canonical Space order lost a physical live row.");
            const auto row = room_ids_.at(room);
            image.spaces.push_back(
                {row.id,
                 row.owner,
                 catalog_.space_at(row.creating).uid,
                 catalog_.space_at(room_state_.at(room).active).uid}
            );
            previous = room;
        }
        if (image.spaces.size() != physical || physical != header.rooms ||
            previous != header.room_tail)
            throw std::logic_error("Canonical Space order disagrees with live membership.");

        physical = 0;
        for (PhysicalSlot item = 0; item < header.item_slots; ++item)
            physical += static_cast<std::size_t>(identities_.at(item).id != 0);
        previous = no_slot;
        for (auto item = header.item_head; item != no_slot; item = item_order_.at(item).next) {
            if (item >= header.item_slots || !identities_.at(item).id ||
                image.items.size() >= physical || item_order_.at(item).previous != previous)
                throw std::logic_error("Canonical Item order lost a physical live row.");
            std::size_t members = 0;
            for (auto member = ownership_.at(item).counter_head; member != no_slot;
                 member = counter_members_.at(member).next)
                if (member >= header.counter_slots || ++members > header.counter_slots)
                    throw std::logic_error(
                        "Canonical Counter membership contains an invalid cursor."
                    );
            if (members != ownership_.at(item).counter_count)
                throw std::logic_error("Canonical Counter membership disagrees with its count.");
            image.items.push_back(view.capture({item, identities_.at(item).generation}));
            previous = item;
        }
        if (image.items.size() != physical || physical != header.items ||
            previous != header.item_tail)
            throw std::logic_error("Canonical Item order disagrees with live membership.");

        physical = 0;
        for (PhysicalSlot job = 0; job < header.job_slots; ++job)
            physical += static_cast<std::size_t>(job_bodies_.at(job).id != 0);
        previous = no_slot;
        for (auto job = header.job_head; job != no_slot; job = job_state_.at(job).order.next) {
            if (job >= header.job_slots || !job_bodies_.at(job).id ||
                image.jobs.size() >= physical || job_state_.at(job).order.previous != previous)
                throw std::logic_error("Canonical Job order lost a physical live row.");
            image.jobs.push_back(view.job({job, job_bodies_.at(job).id}));
            previous = job;
        }
        if (image.jobs.size() != physical || physical != header.jobs || previous != header.job_tail)
            throw std::logic_error("Canonical Job order disagrees with live membership.");

        if (header.has_atmosphere) {
            image.atmospheres.emplace();
            physical = 0;
            for (PhysicalSlot room = 0; room < header.room_slots; ++room)
                physical += static_cast<std::size_t>(atmospheres_.at(room).present);
            previous = no_slot;
            for (auto room = header.atmosphere_head; room != no_slot;
                 room = atmosphere_order_.at(room).next) {
                if (room >= header.room_slots || !atmospheres_.at(room).present ||
                    image.atmospheres->size() >= physical ||
                    atmosphere_order_.at(room).previous != previous)
                    throw std::logic_error("Canonical Atmosphere order lost a physical live row.");
                const auto atmosphere = view.atmosphere(room);
                if (!atmosphere)
                    throw std::logic_error("Canonical Atmosphere order lost its actual override.");
                image.atmospheres->push_back(*atmosphere);
                previous = room;
            }
            if (image.atmospheres->size() != physical || previous != header.atmosphere_tail)
                throw std::logic_error(
                    "Canonical Atmosphere order disagrees with live membership."
                );
        }
        return image;
    }

    void World::settle_construction() {
        if (header_.at(0).pending_admission)
            static_cast<void>(WorldAdmission::world(construction_image(), catalog_));
        while (header_.at(0).unsettled_head != no_slot) {
            const auto room = header_.at(0).unsettled_head;
            rebuild_board(room);
            unmark_board_unsettled(room);
        }
        if (header_.at(0).pending_admission)
            header_.write(0).pending_admission = false;
    }

    SpaceResetResult World::reset_space(Identity space, CatalogSlot definition_slot) {
        const auto room = exact_room(space);
        const auto &definition = catalog_.space_at(definition_slot);
        const auto &board = initial_operand(definition.board);
        if (!definition.initial_board_valid)
            request_admission();
        ReadFence original(memory_);
        const auto before = read(original);
        SpaceResetResult result;
        result.space = space;
        result.previous_definition = catalog_.space_at(room_state_.at(room).active).uid;
        result.active_definition = definition.uid;
        const auto original_current = before.current_space();
        DefinitionId original_definition = 0;
        if (const auto viewed = before.find_room(original_current))
            original_definition = catalog_.space_at(before.room_active_definition(*viewed)).uid;

        std::vector<ItemHandle> roots;
        for (auto item = before.first_item(room); item.slot != no_slot;
             item = before.next_local_item(item))
            roots.push_back(item);

        struct Descendant {
            std::uint64_t order;
            CapturedItem value;
        };

        std::vector<Descendant> descendants;
        for (const auto item : roots) {
            auto removed = force_retire_item_tree(item);
            result.retired.items.push_back(std::move(removed.items.front()));
            for (std::size_t index = 1; index < removed.items.size(); ++index) {
                const auto handle = before.find_item(removed.items[index].id);
                if (!handle)
                    throw std::logic_error("Reset descendant lost its captured before identity.");
                descendants.push_back(
                    {order_keys_.at(handle->slot, original), std::move(removed.items[index])}
                );
            }
            for (const auto &job : removed.aborted_jobs)
                result.retired.aborted_jobs.push_back(job);
        }
        std::ranges::sort(descendants, {}, &Descendant::order);
        for (auto &descendant : descendants)
            result.retired.items.push_back(std::move(descendant.value));
        if (!board.empty())
            mark_board_unsettled(room);
        result.created.reserve(board.size());
        for (const auto &entry : board)
            result.created.push_back(initial_item(entry.item, room, entry.cell.x, entry.cell.y));
        room_state_.write(room).active = definition_slot;
        static_cast<void>(clear_atmosphere_at(room));
        if (original_current != read().current_space()) {
            result.retired.evacuated_from = original_current;
            result.retired.evacuated_to = read().current_space();
            result.evacuated_definition = original_definition;
        }
        touch();
        return result;
    }
} // namespace serakki
