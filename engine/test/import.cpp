#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"
#include "support/wire_fixture.hpp"
#include "world/service/world.hpp"
#include "world/service/world_inspector.hpp"
#include "world_admission/service/world_admission.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>

namespace {
    using namespace serakki::test;
    using namespace serakki;

    void require(bool value, const char *message) {
        if (!value)
            throw std::runtime_error(message);
    }

    CounterNumber number(double value) {
        const auto admitted = CounterNumber::admit(value);
        if (!admitted)
            throw std::runtime_error("Invalid import proof Counter");
        return *admitted;
    }

    ItemHandle item(const WorldRead &read, Identity id) {
        const auto value = read.find_item(id);
        if (!value)
            throw std::runtime_error("Import proof lost an Item");
        return *value;
    }

    JobHandle job(const WorldRead &read, Identity id) {
        const auto value = read.find_job(id);
        if (!value)
            throw std::runtime_error("Import proof lost a Job");
        return *value;
    }

    PhysicalSlot room(const WorldRead &read, Identity id) {
        const auto value = read.find_room(id);
        if (!value)
            throw std::runtime_error("Import proof lost a Space");
        return *value;
    }

    AtmosphereReceipt atmosphere(const WorldRead &read, Identity id) {
        const auto value = read.atmosphere(room(read, id));
        if (!value)
            throw std::runtime_error("Import proof lost an atmosphere override");
        return *value;
    }

    AtmosphereTransitionReceipt transition(const WorldRead &read, Identity id) {
        const auto value = atmosphere(read, id);
        if (!value.transition)
            throw std::runtime_error("Import proof lost an active transition");
        return *value.transition;
    }

    Fixture authored() {
        return Fixture{
            {"items",
             {{"1",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"groups", Fixture::array({20, 20})},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 5}, {"min", 0}, {"max", 10}}})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 50}, {"root", {{"type", "time"}, {"min", 0}, {"max", 1439}}}}}
                 )},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"runtimeMs", 100},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}},
                        {{"uid", 41},
                         {"runtimeMs", 300},
                         {"runWhile", 50},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}}
                   )}}},
                {"interval",
                 Fixture::array(
                     {{{"uid", 30},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"outcome", Fixture::array()}}}
                 )}}},
              {"2",
               {{"ui", "detail"},
                {"trigger", "open"},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 42},
                         {"runtimeMs", 500},
                         {"input", Fixture::array()},
                         {"outcome", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}}
                   )}}}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 100},
                   {"width", 4},
                   {"height", 4},
                   {"atmosphereUid", 200},
                   {"board", Fixture::array()}},
                  {{"uid", 101},
                   {"width", 4},
                   {"height", 4},
                   {"atmosphereUid", 200},
                   {"board", Fixture::array()}},
                  {{"uid", 102},
                   {"width", 4},
                   {"height", 4},
                   {"atmosphereUid", 200},
                   {"board", Fixture::array()}},
                  {{"uid", 103},
                   {"width", 4},
                   {"height", 4},
                   {"atmosphereUid", 200},
                   {"board", Fixture::array()}}}
             )},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"groups", Fixture::array({{{"uid", 20}}})},
            {"atmospheres",
             Fixture::array(
                 {{{"uid", 200}, {"lighting", {{"phases", Fixture::array()}}}},
                  {{"uid", 201}, {"lighting", {{"phases", Fixture::array()}}}},
                  {{"uid", 202}, {"lighting", {{"phases", Fixture::array()}}}}}
             )},
            {"music", {{"playlists", {{"300", Fixture::object()}}}, {"defaultPlaylistUid", 300}}},
            {"start",
             {{"currentSpaceUid", 100},
              {"time", 1500},
              {"initialSpaceUids", Fixture::array({100})}}}};
    }

    constexpr Identity wide_room = UINT64_C(4294967345);

    WorldImage image() {
        WorldImage values;
        values.entry_seen = true;
        values.cheats_ever_enabled = true;
        values.current = 31;
        values.previous = wide_room;
        values.spaces = {{wide_room, 0, 102, 102}, {31, 0, 100, 100}, {7, 12, 101, 101}};
        CapturedItem child{26, 27, 0, 1, {7, 0, 0}, {}, {}};
        child.counters = std::vector<NamedCounter>{{10, {number(2), {0, 2000, 3}}}};
        child.schedule = std::vector<NamedPhase>{{30, 333}};
        CapturedItem owner{12, 13, 14, 1, {31, 0, 0}, {}, {}};
        owner.counters.emplace();
        owner.schedule = std::vector<NamedPhase>{{30, 777}};
        values.items = {child, owner, {3, 4, 0, 2, {31, 1, 0}, {}, {}}};
        values.jobs = {{21, 26, 40, 777, 200}, {6, 12, 41, 333, 150}};
        values.atmospheres = std::vector<AtmosphereReceipt>{
            {wide_room, 201, AtmosphereTransitionReceipt{200, 1, 0.0000001}},
            {31, 202, AtmosphereTransitionReceipt{201, 0.08, -0.0}},
            {7, 201, {}}};
        return values;
    }

    void settle_step(World &world, Identity cutoff) {
        world.begin_intervals();
        world.begin_atmospheres();
        world.advance_atmospheres(cutoff);
        world.finish_step();
    }

    void provisional_atmosphere_source() {
        auto source = authored();
        source["spaces"][0]["atmosphereUid"] = 999;
        const Catalog catalog{FixtureInput(source)};
        WorldImage values;
        values.current = 1;
        values.spaces = {{1, 0, 100, 100}};
        const auto admitted = WorldAdmission::world(std::move(values), catalog);
        IdentityIssuer issuer(1);
        World world(admitted, issuer);
        enum class Repair : std::uint8_t { retarget, reset, credit };
        for (const auto repair : {Repair::retarget, Repair::reset, Repair::credit}) {
            ReadFence original(world.memory());
            const auto old = world.read(original);
            UndoScope command(world.memory());
            world.select_atmosphere(1, 201, 0.01);
            const auto actual = transition(world.read(), 1);
            require(
                actual.from == 999 && actual.duration == 0.01 && actual.elapsed == 0 &&
                    atmosphere(world.read(), 1).target == 201,
                "A transition rejected or replaced the actual unknown default source UID"
            );
            const auto stamp = world.read().mutation_stamp();
            world.select_atmosphere(1, 201, std::numeric_limits<double>::quiet_NaN());
            require(
                world.read().mutation_stamp() == stamp,
                "Same-target selection inspected an unused duration on a provisional source"
            );
            bool rejected = false;
            try {
                world.settle_construction();
            } catch (const Failure &failure) {
                rejected = failure.tag() == FailureTag::runtime &&
                           wire_failure(failure).at("result").at("issues") ==
                               Fixture::array({{{"type", "atmosphere:state"}, {"space", 1}}});
            }
            require(
                rejected,
                "Complete settlement did not diagnose the actual invalid source receipt"
            );
            {
                UndoScope accepted_repair(world.memory());
                switch (repair) {
                case Repair::retarget:
                    world.select_atmosphere(1, 202, 1);
                    require(
                        transition(world.read(), 1).from == 201,
                        "Retarget did not replace the provisional source with its actual old "
                        "target"
                    );
                    break;
                case Repair::reset:
                    static_cast<void>(world.reset_space(1, catalog.space_slot(101)));
                    require(
                        !world.read().atmosphere(room(world.read(), 1)),
                        "Space reset retained its provisional transition"
                    );
                    break;
                case Repair::credit: {
                    const auto cutoff = world.begin_step();
                    world.finish_job_credit();
                    settle_step(world, cutoff);
                    require(
                        !atmosphere(world.read(), 1).transition &&
                            atmosphere(world.read(), 1).target == 201,
                        "Completion credit retained its expired provisional source"
                    );
                    break;
                }
                }
                world.settle_construction();
                accepted_repair.commit();
            }
            WorldInspector::inspect(world);
            require(
                !old.atmosphere(room(old, 1)),
                "A repaired transition leaked into its pinned pre-command observation"
            );
            command.rollback();
            require(
                !world.read().has_atmosphere_map() &&
                    !world.read().atmosphere(room(world.read(), 1)) &&
                    world.read().room_active_definition(room(world.read(), 1)) ==
                        catalog.space_slot(100) &&
                    world.read().timeline_ms() == 0,
                "Outer rollback retained a repaired source, reset definition or environment "
                "credit"
            );
        }
        {
            UndoScope immediate(world.memory());
            world.select_atmosphere(1, 201, 0);
            require(
                !atmosphere(world.read(), 1).transition,
                "Zero-duration selection retained an unknown source transition"
            );
            world.settle_construction();
        }
        WorldInspector::inspect(world);
    }

    // The same due cohort exercises sparse exact rekeys and deferred membership.
    // Child rejection must restore both agendas before the parent continues/rolls back.
    void agenda_batch_membership_and_rollback() {
        const Catalog catalog{FixtureInput(authored())};
        constexpr std::array<unsigned, 16>
            order{0, 2, 1, 3, 5, 4, 7, 6, 9, 8, 11, 10, 13, 12, 15, 14};
        for (const std::size_t population : {4U, 16U}) {
            WorldImage values;
            values.current = 1;
            values.spaces = {{1, 0, 100, 100}};
            for (std::size_t index = 0; index < population; ++index) {
                const auto id = 10 + static_cast<Identity>(order[index]) * 3;
                const std::uint64_t remaining = index < 4 ? 100 - order[index] * 10 : 700;
                CapturedItem owner{id, id + 1, 0, 1, {1, index % 4, index / 4}, {}, {}};
                owner.schedule = std::vector<NamedPhase>{{30, remaining}};
                values.items.push_back(owner);
                values.jobs.push_back({100 + order[index], id, 40, 1000, remaining});
            }
            const auto admitted = WorldAdmission::world(std::move(values), catalog);
            IdentityIssuer issuer(1000);
            World world(admitted, issuer);
            WorldInspector::inspect(world);
            const auto first = item(world.read(), 10);
            const auto second = item(world.read(), 13);
            const auto first_job = job(world.read(), 100);
            const auto second_job = job(world.read(), 101);
            {
                ReadFence pinned(world.memory());
                const auto old = world.read(pinned);
                UndoScope command(world.memory());
                const auto cutoff = world.begin_step();
                world.finish_job_credit();
                std::vector<JobHandle> due_jobs;
                world.collect_due_jobs(due_jobs);
                std::ranges::sort(due_jobs, {}, &JobHandle::id);
                require(due_jobs.size() == 4, "Agenda mode changed the due Job cohort");
                for (std::size_t index = 0; index < due_jobs.size(); ++index)
                    require(
                        due_jobs[index].id == 100 + index &&
                            world.read().job(due_jobs[index]).remaining_ms == 0,
                        "Due Jobs lost exact ID order or complete credit before application"
                    );
                world.begin_intervals();
                std::vector<TimerTurn> turns;
                std::vector<CatalogSlot> due_intervals;
                world.collect_timer_owners(turns);
                std::ranges::sort(turns, {}, &TimerTurn::id);
                require(turns.size() == 4, "Agenda mode changed the due timer cohort");
                for (std::size_t index = 0; index < turns.size(); ++index)
                    require(
                        turns[index].id == 10 + index * 3,
                        "Arbitrary saved order changed exact timer identities"
                    );
                world.credit_timer_owner(first, due_intervals);
                {
                    UndoScope rejected(world.memory());
                    world.credit_timer_owner(second, due_intervals);
                    require(world.erase_job(first_job), "Rejected agenda child lost its first Job");
                    const auto location = world.read().location(second);
                    static_cast<void>(world.retire_item_tree(second));
                    const auto fresh = world.create_item(
                        catalog.item_slot(1),
                        location.space,
                        location.x,
                        location.y
                    );
                    static_cast<void>(
                        world.create_job(fresh, catalog.recipe_slot(catalog.item_slot(1), 40))
                    );
                    require(
                        fresh.slot == second.slot && fresh.generation != second.generation,
                        "Agenda rollback proof did not reuse its pending owner slot"
                    );
                }
                require(
                    world.read().find_item(13) == second &&
                        world.read().find_job(100) == first_job &&
                        world.read().find_job(101) == second_job &&
                        world.read().job(first_job).remaining_ms == 0 &&
                        world.read().timer_frontier() == 10 &&
                        world.read().timer_remaining(second, 0) == 90,
                    "Rejected child lost retry, timer credit, exact membership or frontier"
                );
                ItemHandle successor;
                {
                    UndoScope accepted(world.memory());
                    require(world.erase_job(first_job), "Accepted agenda child lost its first Job");
                    const auto location = world.read().location(second);
                    static_cast<void>(world.retire_item_tree(second));
                    successor = world.create_item(
                        catalog.item_slot(1),
                        location.space,
                        location.x,
                        location.y
                    );
                    static_cast<void>(
                        world.create_job(successor, catalog.recipe_slot(catalog.item_slot(1), 40))
                    );
                    accepted.commit();
                }
                for (std::size_t index = 1; index < turns.size(); ++index) {
                    const auto current = world.read().find_item(turns[index].id);
                    if (current && *current == turns[index].owner)
                        world.credit_timer_owner(turns[index].owner, due_intervals);
                }
                world.begin_atmospheres();
                world.advance_atmospheres(cutoff);
                world.finish_step();
                world.settle_construction();
                WorldInspector::inspect(world);
                require(
                    world.read().timer_remaining(successor, 0) == 1000 &&
                        old.find_item(13) == second && old.job(first_job).remaining_ms == 100 &&
                        old.timer_remaining(first, 0) == 100,
                    "Deferred maintenance credited a newborn or altered its pinned old owners"
                );
                command.rollback();
            }
            WorldInspector::inspect(world);
            require(
                world.read().find_item(13) == second && world.read().find_job(100) == first_job &&
                    world.read().job(first_job).remaining_ms == 100 &&
                    world.read().timer_remaining(first, 0) == 100 &&
                    world.read().timeline_ms() == 0,
                "Outer rollback did not restore valid pre-step agendas and clocks"
            );
            // A second discovery proves rollback restored heap order, rather than
            // merely retaining exact array membership after the completed repair.
            UndoScope replay(world.memory());
            const auto cutoff = world.begin_step();
            world.finish_job_credit();
            std::vector<JobHandle> due_jobs;
            world.collect_due_jobs(due_jobs);
            require(due_jobs.size() == 4, "Rollback changed the next due Job discovery");
            world.begin_intervals();
            std::vector<TimerTurn> turns;
            std::vector<CatalogSlot> due_intervals;
            world.collect_timer_owners(turns);
            std::ranges::sort(turns, {}, &TimerTurn::id);
            require(turns.size() == 4, "Rollback changed the next due timer discovery");
            for (const auto turn : turns)
                world.credit_timer_owner(turn.owner, due_intervals);
            world.begin_atmospheres();
            world.advance_atmospheres(cutoff);
            world.finish_step();
            replay.commit();
            WorldInspector::inspect(world);
        }
    }
} // namespace

void run_import_tests() {
    agenda_batch_membership_and_rollback();
    provisional_atmosphere_source();
    const Catalog catalog{FixtureInput(authored())};
    const auto admitted = WorldAdmission::world(image(), catalog);
    IdentityIssuer issuer(wide_room);
    World world(admitted, issuer);
    require(
        !catalog.startup().time && issuer.cursor() == wide_room &&
            world.read().time().units() == 0 && !world.read().playlist() &&
            world.read().entry_seen() && world.read().cheats_ever_enabled() &&
            world.read().mutation_stamp() == 0,
        "Import read fresh startup/defaults, issued identities or recorded mutation"
    );
    const auto child = item(world.read(), 26);
    const auto owner = item(world.read(), 12);
    const auto peer = item(world.read(), 3);
    const auto unconditional = job(world.read(), 21);
    const auto conditional = job(world.read(), 6);
    require(
        world.read().first_item() == child && world.read().next_item(child) == owner &&
            world.read().next_item(owner) == peer && world.read().first_job() == unconditional &&
            world.read().next_job(unconditional) == conditional &&
            world.read().first_conditional_job() == conditional &&
            world.read().next_conditional_job(conditional).slot == no_slot &&
            world.read().item_job(owner) == conditional,
        "Arbitrary saved array order or separate conditional identity order was lost"
    );
    const auto captured_owner = world.read().capture(owner);
    const auto captured_child = world.read().capture(child);
    require(
        captured_owner.counters && captured_owner.counters->empty() && captured_child.counters &&
            captured_child.counters->size() == 1 &&
            captured_child.counters->front().state.value.number() == 2 &&
            captured_child.counters->front().state.bounds.maximum == 2000 &&
            !world.read().capture(peer).counters && world.read().timer_remaining(child, 0) == 333 &&
            world.read().job(unconditional).duration_ms == 777 &&
            world.read().job(conditional).duration_ms == 333,
        "Import replaced actual paid phases, Counter absence/emptiness or duration with defaults"
    );
    const auto first_override = world.read().first_atmosphere();
    const auto second_override = world.read().next_atmosphere(first_override);
    require(
        world.read().room_id(first_override) == 7 && world.read().room_id(second_override) == 31 &&
            world.read().room_id(world.read().next_atmosphere(second_override)) == wide_room &&
            std::signbit(transition(world.read(), 31).elapsed) &&
            transition(world.read(), wide_room).elapsed == 0.0000001,
        "Import changed JS record order, raw negative zero or fractional transition phase"
    );
    {
        ReadFence pinned(world.memory());
        const auto old = world.read(pinned);
        UndoScope command(world.memory());
        const auto cutoff = world.begin_step();
        require(
            cutoff == wide_room && world.read().job(unconditional).remaining_ms == 200 &&
                world.read().timer_remaining(child, 0) == 333,
            "Old Job/timer phase crossed its credit frontier too early"
        );
        const auto peer_revision = world.read().revision(peer);
        const auto fresh = world.create_job(peer, catalog.recipe_slot(catalog.item_slot(2), 42));
        require(
            issuer.cursor() == cutoff + 1 && world.read().revision(peer) == peer_revision &&
                world.read().job(fresh).remaining_ms == 500,
            "Job creation changed owner revision, issued extra IDs or credited a newborn Job"
        );
        require(
            world.credit_job(conditional, true),
            "Conditional credit did not consume its quantum"
        );
        world.finish_job_credit();
        require(
            world.read().job(unconditional).remaining_ms == 100 &&
                world.read().job(conditional).remaining_ms == 50 &&
                old.job(unconditional).remaining_ms == 200 &&
                old.job(conditional).remaining_ms == 150,
            "Job credit/barrier changed actual duration or mixed pinned clock lanes"
        );
        const auto stamp = world.read().mutation_stamp();
        world.select_atmosphere(31, 202, std::numeric_limits<double>::quiet_NaN());
        require(
            world.read().mutation_stamp() == stamp,
            "Same-target atmosphere selection admitted its unused duration or wrote state"
        );
        world.select_atmosphere(31, 201, 0.08);
        require(
            transition(world.read(), 31).from == 202,
            "Atmosphere retarget used the previous transition source instead of its target"
        );
        const auto fresh_room = world.initialize_space(catalog.space_slot(103), 0);
        world.select_atmosphere(fresh_room, 201, 1);
        settle_step(world, cutoff);
        require(
            transition(world.read(), 31).elapsed == 0.0375 &&
                transition(world.read(), wide_room).elapsed == 0.0375 &&
                transition(world.read(), fresh_room).elapsed == 0 &&
                world.read().timer_remaining(child, 0) == 233 &&
                std::signbit(transition(old, 31).elapsed),
            "Atmosphere credit ignored Space birth eligibility or changed an old read fence"
        );
        {
            UndoScope rejected(world.memory());
            require(world.release_hold(12, 14), "Retirement proof could not release its root hold");
            const auto removed = world.retire_item_tree(owner);
            require(
                removed.aborted_jobs.size() == 2 && world.read().job_count() == 1 &&
                    !world.read().find_job(21) && !world.read().find_job(6) &&
                    !world.read().find_room(7) && removed.aborted_jobs[0].job.duration_ms == 333 &&
                    removed.aborted_jobs[0].space == 31 &&
                    removed.aborted_jobs[1].job.duration_ms == 777 &&
                    removed.aborted_jobs[1].space == 7,
                "Retirement retained owned work/environment or lost actual terminal Job captures"
            );
        }
        require(
            world.read().job_count() == 3 && world.read().find_job(21) == unconditional &&
                world.read().hold(owner) == 14 && world.read().atmosphere(room(world.read(), 7)),
            "Rejected ownership cleanup did not restore Job/atmosphere indexes"
        );
        {
            UndoScope rejected(world.memory());
            require(world.erase_job(unconditional), "Job reuse proof lost its paid Job");
            const auto revision = world.read().revision(child);
            const auto successor =
                world.create_job(child, catalog.recipe_slot(catalog.item_slot(1), 40));
            require(
                successor.slot == unconditional.slot && successor.id != unconditional.id &&
                    !world.read().find_job(unconditional.id) &&
                    world.read().job(successor).duration_ms == 100 &&
                    world.read().revision(child) == revision,
                "Job slot reuse rebound an old identity, copied old duration or changed revision"
            );
        }
        const auto second_cutoff = world.begin_step();
        require(!world.credit_job(conditional, false), "A false RunWhile gate credited work");
        world.finish_job_credit();
        std::vector<JobHandle> due_jobs;
        world.collect_due_jobs(due_jobs);
        require(
            due_jobs.size() == 1 && due_jobs.front() == unconditional &&
                world.read().job(unconditional).remaining_ms == 0 &&
                world.read().job(conditional).remaining_ms == 50 &&
                world.read().job(fresh).remaining_ms == 400,
            "Deadline ready settlement retained an expired deadline or credited a blocked Job"
        );
        settle_step(world, second_cutoff);
        require(
            transition(world.read(), fresh_room).elapsed == 0.0375,
            "A previously newborn Space failed its next ordinary transition credit"
        );
        const auto third_cutoff = world.begin_step();
        world.finish_job_credit();
        std::vector<JobHandle> retry_jobs;
        world.collect_due_jobs(retry_jobs);
        require(
            retry_jobs == due_jobs && world.read().job(unconditional).remaining_ms == 0,
            "The unfinished Job was not ready for retry on the very next tick"
        );
        settle_step(world, third_cutoff);
        require(
            !atmosphere(world.read(), 31).transition && atmosphere(world.read(), 31).target == 201,
            "Completed atmosphere work retained an active transition or lost its target"
        );
        command.rollback();
        require(
            world.read().job_count() == 2 && world.read().job(unconditional).remaining_ms == 200 &&
                world.read().job(conditional).remaining_ms == 150 &&
                world.read().timeline_ms() == 0 &&
                world.read().step_phase() == StepPhase::settled &&
                std::signbit(transition(world.read(), 31).elapsed) &&
                world.read().find_item(26) == child,
            "Outer rollback lost imported phase/header/Job/environment before-images"
        );
    }
    {
        UndoScope clear(world.memory());
        require(
            world.clear_atmosphere(7) && world.clear_atmosphere(31) &&
                world.clear_atmosphere(wide_room) && world.read().has_atmosphere_map() &&
                world.read().first_atmosphere() == no_slot,
            "Deleting the last override erased explicit map presence"
        );
    }
    bool cursor_refused = false;
    try {
        IdentityIssuer low(wide_room - 1);
        World invalid(admitted, low);
    } catch (const std::invalid_argument &) {
        cursor_refused = true;
    }
    require(cursor_refused, "Import accepted a bound issuer below an admitted live role");
    WorldInspector::inspect(world);
}
