#include "world/service/world.hpp"

#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"

#include <algorithm>
#include <bit>
#include <stdexcept>

namespace serakki::next {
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

PhysicalSlot World::agenda_size(Agenda kind) const {
    return kind == Agenda::jobs ? header_.at(0).job_agenda_size : header_.at(0).timer_agenda_size;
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
    const auto entry = agenda_entry(kind, position);
    const auto precedes = [](AgendaEntry left, AgendaEntry right) {
        return left.when == right.when ? left.id < right.id
                                       : std::bit_cast<std::int64_t>(left.when - right.when) < 0;
    };
    while (position) {
        const auto parent = (position - 1) / 2;
        const auto candidate = agenda_entry(kind, parent);
        if (!precedes(entry, candidate))
            break;
        place_agenda(kind, position, candidate);
        position = parent;
    }
    place_agenda(kind, position, entry);
}
void World::sift_agenda_down(Agenda kind, PhysicalSlot position) {
    const auto entry = agenda_entry(kind, position);
    const auto size = agenda_size(kind);
    const auto precedes = [](AgendaEntry left, AgendaEntry right) {
        return left.when == right.when ? left.id < right.id
                                       : std::bit_cast<std::int64_t>(left.when - right.when) < 0;
    };
    for (;;) {
        auto next = static_cast<std::size_t>(position) * 2 + 1;
        if (next >= size)
            break;
        if (next + 1 < size && precedes(agenda_entry(kind, static_cast<PhysicalSlot>(next + 1)),
                                        agenda_entry(kind, static_cast<PhysicalSlot>(next))))
            ++next;
        const auto candidate = agenda_entry(kind, static_cast<PhysicalSlot>(next));
        if (!precedes(candidate, entry))
            break;
        place_agenda(kind, position, candidate);
        position = static_cast<PhysicalSlot>(next);
    }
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
    if (position) {
        const auto parent = agenda_entry(kind, (position - 1) / 2);
        const bool before_parent =
            replacement.when == parent.when
                ? replacement.id < parent.id
                : std::bit_cast<std::int64_t>(replacement.when - parent.when) < 0;
        if (before_parent) {
            sift_agenda_up(kind, position);
            return;
        }
    }
    sift_agenda_down(kind, position);
}

void World::collect_due_jobs(std::vector<JobHandle> &jobs) {
    jobs.clear();
    const auto point = header_.at(0);
    if (point.phase != StepPhase::jobs || !point.job_credit_complete)
        throw std::logic_error("Due Jobs require the completed credit barrier.");
    while (agenda_size(Agenda::jobs)) {
        const auto entry = agenda_entry(Agenda::jobs, 0);
        if (!elapsed(entry.when, point.timeline_ms))
            break;
        const JobHandle handle{entry.slot, entry.id};
        if (!read().live(handle) || entry.id > point.cohort_cursor ||
            job_bodies_.at(entry.slot).conditional)
            throw std::logic_error("A due Job agenda entry lost its eligible exact owner.");
        erase_agenda(Agenda::jobs, entry.slot);
        job_clocks_.write(entry.slot) = {0, true};
        // Retry ownership is installed before an attempt, so a rejected child
        // restores its Job into a complete next-step agenda without stale nodes.
        push_agenda(Agenda::jobs, {point.timeline_ms + 100, entry.id, entry.slot});
        jobs.push_back(handle);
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
            fault =
                fault || !timer.uid || !timer.period_ms ||
                (timer.period_ms && (*timer.period_ms < 100 || *timer.period_ms > last_identity)) ||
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
    while (agenda_size(Agenda::timers)) {
        const auto entry = agenda_entry(Agenda::timers, 0);
        if (!elapsed(entry.when, point.timeline_ms))
            break;
        const ItemHandle handle{entry.slot, identities_.at(entry.slot).generation};
        if (!read().live(handle) || identities_.at(entry.slot).id != entry.id ||
            entry.id > point.cohort_cursor)
            throw std::logic_error("A due timer entry lost its eligible exact owner.");
        erase_agenda(Agenda::timers, entry.slot);
        owners.push_back({entry.id, handle});
    }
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
    const auto &timers = timer_header(catalog_.item_at(identities_.at(slot).definition).intervals);
    for (const auto &timer : timers) {
        static_cast<void>(timer_header(timer.uid));
        static_cast<void>(timer_header(timer.period_ms));
        static_cast<void>(timer_header(catalog_.outcome(timer.outcome).available));
    }
    const auto snapshot = read();
    for (std::size_t index = 0; index < timers.size(); ++index) {
        const auto &timer = timers[index];
        const auto period = *timer.period_ms;
        const auto remaining =
            snapshot.timer_remaining_at(owner, timers_.at(timer.receipt_slot).deadlines.at(slot));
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
    erase_agenda(Agenda::timers, slot);
    auto earliest = timers_.at(timers.front().receipt_slot).deadlines.at(slot);
    for (const auto &timer : timers) {
        const auto deadline = timers_.at(timer.receipt_slot).deadlines.at(slot);
        if (std::bit_cast<std::int64_t>(deadline - earliest) < 0)
            earliest = deadline;
    }
    push_agenda(Agenda::timers, {earliest, id, slot});
}
} // namespace serakki::next
