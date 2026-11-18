#include "world/service/world.hpp"

#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"

#include <algorithm>
#include <stdexcept>

namespace serakki {
    JobHandle WorldRead::job_handle(PhysicalSlot slot) const {
        return slot == no_slot ? JobHandle{} : JobHandle{slot, at(world_.job_bodies_, slot).id};
    }

    bool WorldRead::live(JobHandle handle) const {
        return handle.slot != no_slot && handle.slot < header().job_slots && handle.id &&
               at(world_.job_bodies_, handle.slot).id == handle.id;
    }

    std::size_t WorldRead::job_count() const {
        return header().jobs;
    }

    std::optional<JobHandle> WorldRead::find_job(Identity id) const {
        const auto found = lookup({id, 0});
        if (!found || found->role != World::LookupRole::job)
            return {};
        return job_handle(found->value);
    }

    std::optional<JobHandle> WorldRead::item_job(ItemHandle owner) const {
        if (!live(owner))
            return {};
        const auto slot = at(world_.ownership_, owner.slot).job;
        return slot == no_slot ? std::nullopt : std::optional(job_handle(slot));
    }

    PaidJob WorldRead::job(JobHandle handle) const {
        if (!live(handle))
            throw std::logic_error("Stale Job handle read.");
        const auto body = at(world_.job_bodies_, handle.slot);
        const auto clock = at(world_.job_clocks_, handle.slot);
        std::uint64_t remaining = 0;
        if (!clock.ready) {
            if (body.conditional)
                remaining = clock.value;
            else {
                const auto &point = header();
                auto now = point.timeline_ms;
                if (body.id <= point.cohort_cursor && point.phase == StepPhase::jobs &&
                    !point.job_credit_complete)
                    now -= 100;
                const auto future = clock.value - now;
                remaining = future <= last_identity ? future : 0;
            }
        }
        return {body.id,
                at(world_.identities_, body.owner).id,
                world_.catalog_.recipe_at(body.recipe).uid,
                body.duration_ms,
                remaining};
    }

    bool WorldRead::job_is_conditional(JobHandle handle) const {
        if (!live(handle))
            throw std::logic_error("Stale Job classification read.");
        return at(world_.job_bodies_, handle.slot).conditional;
    }

    JobHandle WorldRead::first_job() const {
        return job_handle(header().job_head);
    }

    JobHandle WorldRead::next_job(JobHandle handle) const {
        if (!live(handle))
            throw std::logic_error("Stale Job cursor read.");
        return job_handle(at(world_.job_state_, handle.slot).order.next);
    }

    JobHandle WorldRead::first_conditional_job() const {
        return job_handle(header().conditional_head);
    }

    JobHandle WorldRead::next_conditional_job(JobHandle handle) const {
        if (!live(handle))
            throw std::logic_error("Stale conditional Job cursor read.");
        return job_handle(at(world_.conditional_job_order_, handle.slot).next);
    }

    std::uint64_t WorldRead::timeline_ms() const {
        return header().timeline_ms;
    }

    Identity WorldRead::cohort_cursor() const {
        return header().cohort_cursor;
    }

    Identity WorldRead::timer_frontier() const {
        return header().timer_frontier;
    }

    StepPhase WorldRead::step_phase() const {
        return header().phase;
    }

    JobHandle World::install_job(const PaidJob &value) {
        const auto owner = read().find_item(value.owner);
        if (!owner || ownership_.at(owner->slot).job != no_slot)
            throw std::logic_error("Closed World Job lost its unique live owner.");
        const auto recipe_slot =
            catalog_.recipe_slot(identities_.at(owner->slot).definition, value.recipe);
        if (recipe_slot == missing_catalog_slot)
            throw std::logic_error("Closed World Job lost its authored recipe.");
        auto slot = header_.at(0).free_job;
        if (slot == no_slot) {
            if (header_.at(0).job_slots == no_slot)
                throw std::bad_alloc();
            slot = header_.write(0).job_slots++;
        } else
            header_.write(0).free_job = job_state_.at(slot).free_next;
        const bool conditional = catalog_.recipe_at(recipe_slot).run_while.uid != 0;
        job_bodies_.write(
            slot
        ) = {value.id, owner->slot, recipe_slot, value.duration_ms, conditional};
        job_clocks_.write(slot) = {conditional ? value.remaining_ms
                                               : header_.at(0).timeline_ms + value.remaining_ms,
                                   value.remaining_ms == 0};
        const auto tail = header_.at(0).job_tail;
        job_state_.write(slot) = {{tail, no_slot}, no_slot, no_slot};
        if (tail == no_slot)
            header_.write(0).job_head = slot;
        else
            job_state_.write(tail).order.next = slot;
        header_.write(0).job_tail = slot;
        ownership_.write(owner->slot).job = slot;
        index_insert({value.id, 0}, slot, LookupRole::job);
        ++header_.write(0).jobs;
        if (!conditional) {
            const auto delay = std::max(UINT64_C(100), value.remaining_ms);
            push_agenda(Agenda::jobs, {header_.at(0).timeline_ms + delay, value.id, slot});
        }
        return {slot, value.id};
    }

    void World::link_conditional_job(PhysicalSlot slot) {
        const auto tail = header_.at(0).conditional_tail;
        if (tail != no_slot && job_bodies_.at(tail).id >= job_bodies_.at(slot).id)
            throw std::logic_error("Conditional Jobs must link in identity order.");
        conditional_job_order_.write(slot) = {tail, no_slot};
        if (tail == no_slot)
            header_.write(0).conditional_head = slot;
        else
            conditional_job_order_.write(tail).next = slot;
        header_.write(0).conditional_tail = slot;
    }

    JobHandle World::create_job(ItemHandle owner, CatalogSlot recipe_slot) {
        const auto slot = exact_item(owner);
        const auto id = identities_.at(slot).id;
        if (holds_.at(slot))
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, id}},
                "The selected Item is held."
            );
        const auto &recipe = catalog_.recipe_at(recipe_slot);
        if (recipe.owner != identities_.at(slot).definition || ownership_.at(slot).job != no_slot)
            throw std::logic_error(
                "Job admission must settle recipe ownership and paid-work exclusion."
            );
        const PaidJob value{issuer_.issue(),
                            id,
                            recipe.uid,
                            recipe.duration_ms,
                            recipe.duration_ms};
        const auto handle = install_job(value);
        if (job_bodies_.at(handle.slot).conditional)
            link_conditional_job(handle.slot);
        touch();
        return handle;
    }

    bool World::erase_job(JobHandle handle) {
        if (!read().live(handle))
            return false;
        const auto body = job_bodies_.at(handle.slot);
        erase_agenda(Agenda::jobs, handle.slot);
        const auto links = job_state_.at(handle.slot).order;
        if (links.previous == no_slot)
            header_.write(0).job_head = links.next;
        else
            job_state_.write(links.previous).order.next = links.next;
        if (links.next == no_slot)
            header_.write(0).job_tail = links.previous;
        else
            job_state_.write(links.next).order.previous = links.previous;
        if (body.conditional) {
            const auto conditional = conditional_job_order_.at(handle.slot);
            if (conditional.previous == no_slot)
                header_.write(0).conditional_head = conditional.next;
            else
                conditional_job_order_.write(conditional.previous).next = conditional.next;
            if (conditional.next == no_slot)
                header_.write(0).conditional_tail = conditional.previous;
            else
                conditional_job_order_.write(conditional.next).previous = conditional.previous;
        }
        ownership_.write(body.owner).job = no_slot;
        index_erase({body.id, 0});
        job_bodies_.write(handle.slot).id = 0;
        job_state_.write(handle.slot).free_next = header_.at(0).free_job;
        header_.write(0).free_job = handle.slot;
        --header_.write(0).jobs;
        touch();
        return true;
    }

    bool World::credit_job(JobHandle handle, bool runnable) {
        const auto point = header_.at(0);
        if (point.phase != StepPhase::jobs || point.job_credit_complete)
            throw std::logic_error("Conditional Job credit requires the pre-credit Job barrier.");
        if (!read().live(handle) || handle.id > point.cohort_cursor || !runnable)
            return false;
        if (!job_bodies_.at(handle.slot).conditional)
            throw std::logic_error("Unconditional Jobs advance through their deadline agenda.");
        const auto clock = job_clocks_.at(handle.slot);
        if (clock.ready)
            return false;
        job_clocks_.write(handle.slot) = {clock.value <= 100 ? 0 : clock.value - 100,
                                          clock.value <= 100};
        touch();
        return true;
    }

    bool World::mark_job_ready(JobHandle handle) {
        const auto point = header_.at(0);
        if (point.phase != StepPhase::jobs || !point.job_credit_complete)
            throw std::logic_error("Deadline settlement requires completed Job credit.");
        if (!read().live(handle) || handle.id > point.cohort_cursor ||
            job_clocks_.at(handle.slot).ready)
            return false;
        if (job_bodies_.at(handle.slot).conditional)
            throw std::logic_error("Conditional readiness belongs to its admitted credit writer.");
        if (read().job(handle).remaining_ms)
            return false;
        job_clocks_.write(handle.slot) = {0, true};
        touch();
        return true;
    }

    Identity World::begin_step() {
        if (header_.at(0).phase != StepPhase::settled)
            throw std::logic_error("A fixed step must finish before the next begins.");
        const auto cutoff = issuer_.cursor();
        auto &point = header_.write(0);
        point.clock = point.clock.next_step();
        point.timeline_ms += 100;
        point.cohort_cursor = cutoff;
        point.timer_frontier = 0;
        point.phase = StepPhase::jobs;
        point.job_credit_complete = false;
        touch();
        return cutoff;
    }

    void World::finish_job_credit() {
        if (header_.at(0).phase != StepPhase::jobs || header_.at(0).job_credit_complete)
            throw std::logic_error("Job credit barrier is out of phase.");
        header_.write(0).job_credit_complete = true;
    }

    void World::begin_intervals() {
        if (header_.at(0).phase != StepPhase::jobs || !header_.at(0).job_credit_complete)
            throw std::logic_error("Intervals require completed Job credit.");
        header_.write(0).phase = StepPhase::intervals;
    }

    void World::set_timer_frontier(Identity owner) {
        const auto point = header_.at(0);
        if (point.phase != StepPhase::intervals || owner < point.timer_frontier ||
            owner > point.cohort_cursor)
            throw std::logic_error("Timer owner frontier is out of phase or cohort.");
        header_.write(0).timer_frontier = owner;
    }

    void World::begin_atmospheres() {
        if (header_.at(0).phase != StepPhase::intervals)
            throw std::logic_error("Atmosphere credit requires the interval phase.");
        header_.write(0).phase = StepPhase::atmosphere;
    }

    void World::finish_step() {
        if (header_.at(0).phase != StepPhase::atmosphere)
            throw std::logic_error("A fixed step must settle its atmosphere phase.");
        repair_agenda(Agenda::jobs);
        repair_agenda(Agenda::timers);
        header_.write(0).phase = StepPhase::settled;
    }
} // namespace serakki
