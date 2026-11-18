#include "world/service/world.hpp"

#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"

#include <cmath>
#include <stdexcept>

namespace serakki {
    bool WorldRead::has_atmosphere_map() const {
        return header().has_atmosphere;
    }

    std::optional<AtmosphereReceipt> WorldRead::atmosphere(PhysicalSlot room) const {
        const auto body = at(world_.atmospheres_, room);
        if (!body.present)
            return {};
        AtmosphereReceipt value{room_id(room), world_.catalog_.atmospheres()[body.target].uid, {}};
        if (body.from) {
            const auto clock = at(world_.atmosphere_clocks_, room);
            value.transition =
                AtmosphereTransitionReceipt{body.from, clock.duration, clock.elapsed};
        }
        return value;
    }

    PhysicalSlot WorldRead::first_atmosphere() const {
        return header().atmosphere_head;
    }

    PhysicalSlot WorldRead::next_atmosphere(PhysicalSlot room) const {
        return at(world_.atmosphere_order_, room).next;
    }

    void World::link_atmosphere(PhysicalSlot room) {
        const auto id = room_ids_.at(room).id;
        PhysicalSlot previous = header_.at(0).atmosphere_tail;
        PhysicalSlot next = no_slot;
        if (id < UINT32_MAX) {
            previous = header_.at(0).atmosphere_numeric_tail;
            if (previous != no_slot && room_ids_.at(previous).id > id) {
                next = header_.at(0).atmosphere_head;
                while (next != no_slot && room_ids_.at(next).id < UINT32_MAX &&
                       room_ids_.at(next).id < id)
                    next = atmosphere_order_.at(next).next;
                previous = next == no_slot ? header_.at(0).atmosphere_tail
                                           : atmosphere_order_.at(next).previous;
            } else
                next = previous == no_slot ? header_.at(0).atmosphere_head
                                           : atmosphere_order_.at(previous).next;
            if (next == no_slot || room_ids_.at(next).id >= UINT32_MAX)
                header_.write(0).atmosphere_numeric_tail = room;
        }
        atmosphere_order_.write(room) = {previous, next};
        if (previous == no_slot)
            header_.write(0).atmosphere_head = room;
        else
            atmosphere_order_.write(previous).next = room;
        if (next == no_slot)
            header_.write(0).atmosphere_tail = room;
        else
            atmosphere_order_.write(next).previous = room;
    }

    void World::link_transition(PhysicalSlot room) {
        const auto tail = header_.at(0).transition_tail;
        transition_order_.write(room) = {tail, no_slot};
        if (tail == no_slot)
            header_.write(0).transition_head = room;
        else
            transition_order_.write(tail).next = room;
        header_.write(0).transition_tail = room;
    }

    void World::unlink_transition(PhysicalSlot room) {
        const auto links = transition_order_.at(room);
        if (links.previous == no_slot)
            header_.write(0).transition_head = links.next;
        else
            transition_order_.write(links.previous).next = links.next;
        if (links.next == no_slot)
            header_.write(0).transition_tail = links.previous;
        else
            transition_order_.write(links.next).previous = links.previous;
        transition_order_.write(room) = {};
    }

    void World::install_atmosphere(PhysicalSlot room, const AtmosphereReceipt &value) {
        const auto old = atmospheres_.at(room);
        const auto *target = catalog_.atmosphere(value.target);
        if (!target)
            throw std::logic_error("Closed World lost an atmosphere definition.");
        const auto target_slot = static_cast<CatalogSlot>(target - catalog_.atmospheres().data());
        DefinitionId from = 0;
        AtmosphereClock clock;
        if (value.transition) {
            from = value.transition->from;
            clock = {value.transition->duration, value.transition->elapsed};
        }
        if (!old.present)
            link_atmosphere(room);
        if (!old.from && from)
            link_transition(room);
        else if (old.from && !from)
            unlink_transition(room);
        atmospheres_.write(room) = {target_slot, from, true};
        atmosphere_clocks_.write(room) = clock;
        header_.write(0).has_atmosphere = true;
    }

    void World::select_atmosphere(Identity space, DefinitionId target, double duration) {
        const auto failure = [&](const char *reason) {
            return Failure(FailureTag::atmosphere,
                           {{FailureField::space, space},
                            {FailureField::atmosphere_uid, target},
                            {FailureField::reason, reason}},
                           "Atmosphere transition cannot resolve its context.");
        };
        if (!catalog_.atmosphere(target))
            throw failure("missing-atmosphere");
        const auto room = read().find_room(space);
        if (!room)
            throw failure("missing-space");
        const auto previous = read().effective_atmosphere(*room);
        if (!previous.uid)
            throw failure("missing-atmosphere");
        if (previous.uid == target)
            return;
        if (!std::isfinite(duration) || duration < 0 || duration > 1440)
            throw Failure(FailureCode::runtime, "Atmosphere duration is invalid.");
        AtmosphereReceipt next{space, target, {}};
        if (duration != 0)
            next.transition = AtmosphereTransitionReceipt{previous.uid, duration, 0};
        install_atmosphere(*room, next);
        if (next.transition && !previous.found())
            request_admission();
        touch();
    }

    bool World::clear_atmosphere_at(PhysicalSlot room) {
        const auto body = atmospheres_.at(room);
        if (!body.present)
            return false;
        if (body.from)
            unlink_transition(room);
        const auto links = atmosphere_order_.at(room);
        if (links.previous == no_slot)
            header_.write(0).atmosphere_head = links.next;
        else
            atmosphere_order_.write(links.previous).next = links.next;
        if (links.next == no_slot)
            header_.write(0).atmosphere_tail = links.previous;
        else
            atmosphere_order_.write(links.next).previous = links.previous;
        if (header_.at(0).atmosphere_numeric_tail == room) {
            const auto previous = links.previous;
            header_.write(0).atmosphere_numeric_tail =
                previous != no_slot && room_ids_.at(previous).id < UINT32_MAX ? previous : no_slot;
        }
        atmospheres_.write(room) = {};
        atmosphere_order_.write(room) = {};
        touch();
        return true;
    }

    bool World::clear_atmosphere(Identity space) {
        return clear_atmosphere_at(exact_room(space));
    }

    void World::advance_atmospheres(Identity step_cutoff) {
        auto room = header_.at(0).transition_head;
        while (room != no_slot) {
            const auto next = transition_order_.at(room).next;
            if (room_ids_.at(room).id <= step_cutoff) {
                const auto clock = atmosphere_clocks_.at(room);
                const auto scaled = (clock.elapsed + 0.0375) * 10'000.0;
                const auto lower = std::floor(scaled);
                const auto elapsed = (scaled - lower < 0.5 ? lower : lower + 1) / 10'000.0;
                if (elapsed >= clock.duration) {
                    atmospheres_.write(room).from = 0;
                    unlink_transition(room);
                } else
                    atmosphere_clocks_.write(room).elapsed = elapsed;
                touch();
            }
            room = next;
        }
    }
} // namespace serakki
