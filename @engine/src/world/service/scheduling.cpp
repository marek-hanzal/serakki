#include "world/service/world.hpp"

#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"

#include <algorithm>
#include <bit>
#include <stdexcept>

namespace serakki {
    namespace {
        bool elapsed(std::uint64_t deadline, std::uint64_t now) noexcept {
            return std::bit_cast<std::int64_t>(deadline - now) <= 0;
        }

        template <typename T> const T &timer_header(const Prepared<T> &value) {
            if (!value)
                throw Failure(FailureCode::runtime, value.error().message);
            return *value;
        }
    } // namespace

    bool World::agenda_precedes(AgendaEntry left, AgendaEntry right) noexcept {
        return left.when == right.when ? left.id < right.id
                                       : std::bit_cast<std::int64_t>(left.when - right.when) < 0;
    }

    bool World::agenda_repair_deferred(Agenda kind) const {
        return kind == Agenda::jobs ? header_.at(0).job_agenda_deferred
                                    : header_.at(0).timer_agenda_deferred;
    }

    void World::defer_agenda_repair(Agenda kind, std::size_t due) {
        const auto size = agenda_size(kind);
        // Both counts are bounded by the u32 agenda size, so the u64 products fit.
        if (static_cast<std::uint64_t>(due) * static_cast<std::uint64_t>(std::bit_width(size)) <=
            static_cast<std::uint64_t>(size) * 2)
            return;
        if (kind == Agenda::jobs)
            header_.write(0).job_agenda_deferred = true;
        else
            header_.write(0).timer_agenda_deferred = true;
    }

    void World::repair_agenda(Agenda kind) {
        if (!agenda_repair_deferred(kind))
            return;
        for (auto position = agenda_size(kind) / 2; position; --position)
            sift_agenda_down(kind, position - 1);
        if (kind == Agenda::jobs)
            header_.write(0).job_agenda_deferred = false;
        else
            header_.write(0).timer_agenda_deferred = false;
    }

    PhysicalSlot World::agenda_size(Agenda kind) const {
        return kind == Agenda::jobs ? header_.at(0).job_agenda_size
                                    : header_.at(0).timer_agenda_size;
    }

    World::AgendaEntry World::agenda_entry(Agenda kind, PhysicalSlot position) const {
        return kind == Agenda::jobs ? job_agenda_.at(position) : timer_agenda_.at(position);
    }

    PhysicalSlot World::agenda_position(Agenda kind, PhysicalSlot slot) const {
        return kind == Agenda::jobs ? job_state_.at(slot).agenda_position
                                    : timer_state_.at(slot).agenda_position;
    }

    void World::set_agenda_size(Agenda kind, PhysicalSlot size) {
        if (kind == Agenda::jobs)
            header_.write(0).job_agenda_size = size;
        else
            header_.write(0).timer_agenda_size = size;
    }

    void World::set_agenda_position(Agenda kind, PhysicalSlot slot, PhysicalSlot position) {
        if (kind == Agenda::jobs)
            job_state_.write(slot).agenda_position = position;
        else
            timer_state_.write(slot).agenda_position = position;
    }

    void World::place_agenda(Agenda kind, PhysicalSlot position, AgendaEntry entry) {
        if (kind == Agenda::jobs)
            job_agenda_.write(position) = entry;
        else
            timer_agenda_.write(position) = entry;
        set_agenda_position(kind, entry.slot, position);
    }

    void World::sift_agenda_up(Agenda kind, PhysicalSlot position) {
        const auto original = position;
        const auto entry = agenda_entry(kind, position);
        while (position) {
            const auto parent = (position - 1) / 2;
            const auto candidate = agenda_entry(kind, parent);
            if (!agenda_precedes(entry, candidate))
                break;
            place_agenda(kind, position, candidate);
            position = parent;
        }
        if (position != original)
            place_agenda(kind, position, entry);
    }

    void World::sift_agenda_down(Agenda kind, PhysicalSlot position) {
        const auto original = position;
        const auto entry = agenda_entry(kind, position);
        const auto size = agenda_size(kind);
        for (;;) {
            auto next = static_cast<std::size_t>(position) * 2 + 1;
            if (next >= size)
                break;
            if (next + 1 < size && agenda_precedes(
                                       agenda_entry(kind, static_cast<PhysicalSlot>(next + 1)),
                                       agenda_entry(kind, static_cast<PhysicalSlot>(next))
                                   ))
                ++next;
            const auto candidate = agenda_entry(kind, static_cast<PhysicalSlot>(next));
            if (!agenda_precedes(candidate, entry))
                break;
            place_agenda(kind, position, candidate);
            position = static_cast<PhysicalSlot>(next);
        }
        if (position != original)
            place_agenda(kind, position, entry);
    }

    void World::push_agenda(Agenda kind, AgendaEntry entry) {
        const auto size = agenda_size(kind);
        if (size == no_slot)
            throw std::bad_alloc();
        if (agenda_position(kind, entry.slot) != no_slot)
            throw std::logic_error("An agenda owner already has an exact live entry.");
        set_agenda_size(kind, size + 1);
        place_agenda(kind, size, entry);
        if (!agenda_repair_deferred(kind))
            sift_agenda_up(kind, size);
    }

    void World::erase_agenda(Agenda kind, PhysicalSlot slot) {
        const auto position = agenda_position(kind, slot);
        if (position == no_slot)
            return;
        const auto size = agenda_size(kind);
        if (position >= size || agenda_entry(kind, position).slot != slot)
            throw std::logic_error("Agenda locator lost its exact owner.");
        const auto replacement = agenda_entry(kind, size - 1);
        set_agenda_position(kind, slot, no_slot);
        set_agenda_size(kind, size - 1);
        if (position == size - 1)
            return;
        place_agenda(kind, position, replacement);
        if (agenda_repair_deferred(kind))
            return;
        if (position) {
            const auto parent = agenda_entry(kind, (position - 1) / 2);
            if (agenda_precedes(replacement, parent)) {
                sift_agenda_up(kind, position);
                return;
            }
        }
        sift_agenda_down(kind, position);
    }

    void World::rekey_agenda(Agenda kind, AgendaEntry entry) {
        const auto position = agenda_position(kind, entry.slot);
        if (position == no_slot || position >= agenda_size(kind))
            throw std::logic_error("Agenda rekey lost its live owner locator.");
        const auto previous = agenda_entry(kind, position);
        if (previous.slot != entry.slot || previous.id != entry.id)
            throw std::logic_error("Agenda rekey lost its exact live owner.");
        if (previous.when == entry.when)
            return;
        if (kind == Agenda::jobs)
            job_agenda_.write(position).when = entry.when;
        else
            timer_agenda_.write(position).when = entry.when;
        if (agenda_repair_deferred(kind))
            return;
        if (agenda_precedes(entry, previous))
            sift_agenda_up(kind, position);
        else
            sift_agenda_down(kind, position);
    }

    void World::collect_due_jobs(std::vector<JobHandle> &jobs) {
        jobs.clear();
        const auto point = header_.at(0);
        if (point.phase != StepPhase::jobs || !point.job_credit_complete)
            throw std::logic_error("Due Jobs require the completed credit barrier.");
        if (agenda_repair_deferred(Agenda::jobs))
            throw std::logic_error("Due Job discovery requires a valid heap.");
        const auto size = agenda_size(Agenda::jobs);
        const auto append = [&](PhysicalSlot position) {
            const auto entry = agenda_entry(Agenda::jobs, position);
            if (!elapsed(entry.when, point.timeline_ms))
                return;
            const JobHandle handle{entry.slot, entry.id};
            if (!read().live(handle) || entry.id > point.cohort_cursor ||
                job_bodies_.at(entry.slot).conditional ||
                agenda_position(Agenda::jobs, entry.slot) != position)
                throw std::logic_error("A due Job agenda entry lost its eligible exact owner.");
            jobs.push_back(handle);
        };
        if (size)
            append(0);
        // Discovery makes no writes: a future node prunes its complete heap subtree.
        for (std::size_t index = 0; index < jobs.size(); ++index) {
            const auto position = agenda_position(Agenda::jobs, jobs[index].slot);
            const auto left = static_cast<std::uint64_t>(position) * 2 + 1;
            if (left < size)
                append(static_cast<PhysicalSlot>(left));
            if (left + 1 < size)
                append(static_cast<PhysicalSlot>(left + 1));
        }
        defer_agenda_repair(Agenda::jobs, jobs.size());
        // Every due Job is ready and owns its next-step retry before any completion.
        // A refused child restores this entry together with its parent's repair mode.
        for (const auto handle : jobs) {
            const auto clock = job_clocks_.at(handle.slot);
            if (clock.value || !clock.ready)
                job_clocks_.write(handle.slot) = {0, true};
            rekey_agenda(Agenda::jobs, {point.timeline_ms + 100, handle.id, handle.slot});
        }
    }

    void World::activate_timer_owner(PhysicalSlot slot) {
        if (!(ownership_.at(slot).presence & ItemOwnership::schedule))
            return;
        timer_state_.write(slot) = {};
        const auto &definition = catalog_.item_at(identities_.at(slot).definition);
        bool fault = !definition.intervals;
        if (definition.intervals)
            for (const auto &timer : *definition.intervals)
                fault = fault || !timer.uid || !timer.period_ms ||
                        (timer.period_ms &&
                         (*timer.period_ms < 100 || *timer.period_ms > last_identity)) ||
                        !catalog_.outcome(timer.outcome).available;
        if (fault) {
            const auto tail = header_.at(0).timer_fault_tail;
            if (tail != no_slot && identities_.at(tail).id >= identities_.at(slot).id)
                throw std::logic_error("Timer fault owners must link in identity order.");
            timer_state_.write(slot).fault_order = {tail, no_slot};
            timer_state_.write(slot).fault_member = true;
            if (tail == no_slot)
                header_.write(0).timer_fault_head = slot;
            else
                timer_state_.write(tail).fault_order.next = slot;
            header_.write(0).timer_fault_tail = slot;
            return;
        }
        const auto &timers = *definition.intervals;
        auto earliest = timers_.at(timers.front().receipt_slot).deadlines.at(slot);
        for (const auto &timer : timers) {
            const auto deadline = timers_.at(timer.receipt_slot).deadlines.at(slot);
            if (std::bit_cast<std::int64_t>(deadline - earliest) < 0)
                earliest = deadline;
        }
        push_agenda(Agenda::timers, {earliest, identities_.at(slot).id, slot});
    }

    void World::deactivate_timer_owner(PhysicalSlot slot) {
        const auto state = timer_state_.at(slot);
        if (state.agenda_position == no_slot && !state.fault_member)
            return;
        erase_agenda(Agenda::timers, slot);
        if (state.fault_member) {
            if (state.fault_order.previous == no_slot)
                header_.write(0).timer_fault_head = state.fault_order.next;
            else
                timer_state_.write(state.fault_order.previous).fault_order.next =
                    state.fault_order.next;
            if (state.fault_order.next == no_slot)
                header_.write(0).timer_fault_tail = state.fault_order.previous;
            else
                timer_state_.write(state.fault_order.next).fault_order.previous =
                    state.fault_order.previous;
        }
        timer_state_.write(slot) = {};
    }

    void World::initialize_timer_agendas() {
        std::vector<PhysicalSlot> owners;
        for (PhysicalSlot slot = 0; slot < header_.at(0).item_slots; ++slot)
            if (identities_.at(slot).id && (ownership_.at(slot).presence & ItemOwnership::schedule))
                owners.push_back(slot);
        std::ranges::sort(owners, [this](PhysicalSlot left, PhysicalSlot right) {
            return identities_.at(left).id < identities_.at(right).id;
        });
        for (const auto slot : owners)
            activate_timer_owner(slot);
    }

    void World::collect_timer_owners(std::vector<TimerTurn> &owners) {
        owners.clear();
        const auto point = header_.at(0);
        if (point.phase != StepPhase::intervals)
            throw std::logic_error("Timer cohorts require the interval phase.");
        if (agenda_repair_deferred(Agenda::timers))
            throw std::logic_error("Due timer discovery requires a valid heap.");
        const auto size = agenda_size(Agenda::timers);
        const auto append = [&](PhysicalSlot position) {
            const auto entry = agenda_entry(Agenda::timers, position);
            if (!elapsed(entry.when, point.timeline_ms))
                return;
            const ItemHandle handle{entry.slot, identities_.at(entry.slot).generation};
            if (!read().live(handle) || identities_.at(entry.slot).id != entry.id ||
                entry.id > point.cohort_cursor ||
                agenda_position(Agenda::timers, entry.slot) != position)
                throw std::logic_error("A due timer entry lost its eligible exact owner.");
            owners.push_back({entry.id, handle});
        };
        if (size)
            append(0);
        for (std::size_t index = 0; index < owners.size(); ++index) {
            const auto position = agenda_position(Agenda::timers, owners[index].owner.slot);
            const auto left = static_cast<std::uint64_t>(position) * 2 + 1;
            if (left < size)
                append(static_cast<PhysicalSlot>(left));
            if (left + 1 < size)
                append(static_cast<PhysicalSlot>(left + 1));
        }
        // Fault owners do not perform normal agenda rekeys and cannot justify a rebuild.
        defer_agenda_repair(Agenda::timers, owners.size());
        for (auto slot = point.timer_fault_head; slot != no_slot;
             slot = timer_state_.at(slot).fault_order.next) {
            if (identities_.at(slot).id > point.cohort_cursor)
                break;
            owners.push_back({identities_.at(slot).id, {slot, identities_.at(slot).generation}});
        }
    }

    void World::credit_timer_owner(ItemHandle owner, std::vector<CatalogSlot> &due_intervals) {
        due_intervals.clear();
        const auto slot = exact_item(owner);
        const auto point = header_.at(0);
        const auto id = identities_.at(slot).id;
        if (point.phase != StepPhase::intervals || id > point.cohort_cursor ||
            id <= point.timer_frontier)
            throw std::logic_error("Timer credit requires its eligible identity-ordered turn.");
        const auto &timers =
            timer_header(catalog_.item_at(identities_.at(slot).definition).intervals);
        for (const auto &timer : timers) {
            static_cast<void>(timer_header(timer.uid));
            static_cast<void>(timer_header(timer.period_ms));
            static_cast<void>(timer_header(catalog_.outcome(timer.outcome).available));
        }
        const auto snapshot = read();
        for (std::size_t index = 0; index < timers.size(); ++index) {
            const auto &timer = timers[index];
            const auto period = *timer.period_ms;
            const auto remaining = snapshot.timer_remaining_at(
                owner,
                timers_.at(timer.receipt_slot).deadlines.at(slot)
            );
            if (period < 100 || period > last_identity || !remaining || remaining > period)
                throw Failure(FailureCode::runtime, "Interval phase is invalid.");
            if (remaining <= 100)
                due_intervals.push_back(static_cast<CatalogSlot>(index));
        }
        for (const auto index : due_intervals) {
            const auto &timer = timers[index];
            timers_.at(timer.receipt_slot).deadlines.write(slot) += *timer.period_ms;
        }
        set_timer_frontier(id);
        auto earliest = timers_.at(timers.front().receipt_slot).deadlines.at(slot);
        for (const auto &timer : timers) {
            const auto deadline = timers_.at(timer.receipt_slot).deadlines.at(slot);
            if (std::bit_cast<std::int64_t>(deadline - earliest) < 0)
                earliest = deadline;
        }
        rekey_agenda(Agenda::timers, {earliest, id, slot});
    }
} // namespace serakki
