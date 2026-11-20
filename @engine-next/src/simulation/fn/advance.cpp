// long-file: 260 lines; one owner: the phases of a simulation step, whose cutoff, frontier and attempt savepoints only make sense together.
#include "simulation/fn/advance.hpp"

#include "apply/fn/apply_plan.hpp"
#include "condition/fn/evaluate_condition.hpp"
#include "plan/fn/select_plan.hpp"

#include <algorithm>
#include <cmath>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        class Step {
          public:
            explicit Step(ApplyContext &context)
                : context_(context), world_(context.world), config_(context.world.config()) {
            }

            std::optional<Failure> run() {
                const auto original = world_.read().places().current;
                begin();
                if (auto failure = jobs())
                    return failure;
                world_.set_step({World::Step::Phase::intervals, cutoff_, 0});
                if (auto failure = intervals())
                    return failure;
                world_.set_step({});
                atmospheres();
                world_.settle_previous(original);
                return std::nullopt;
            }

          private:
            ApplyContext &context_;
            World &world_;
            const Config &config_;
            Identity cutoff_ = 0;

            void begin() {
                cutoff_ = context_.issuer.cursor();
                auto clock = world_.read().clock();
                clock.time = {(clock.time.units + GameTime::step) % GameTime::day};
                clock.timeline += 100;
                world_.update_clock(clock);
                world_.set_step({World::Step::Phase::jobs, cutoff_, 0});
            }

            // The facts an owner's Conditions read in a step: the World as it stands.
            OutcomeFrame frame(const WorldRead &read, std::uint32_t owner) const {
                const auto core = read.item_core(owner);
                const auto origin = read.location(owner);
                return {read, read, read, owner, core.id, origin, origin, 0, core.definition};
            }

            // Runs one selected plan as an attempt: a refusal rolls its writes and
            // receipts back, keeping its draws and identities; a fault fails the step.
            template <class Select, class Before>
            std::optional<Failure> attempt(std::uint32_t owner, Select select, Before before) {
                const auto mark = context_.journal.open();
                const Snapshot snapshot(context_.journal, mark);
                const auto frame = this->frame(world_.read(snapshot), owner);
                const auto plan = select(frame);
                if (!plan) {
                    context_.journal.rollback(mark);
                    return plan.error();
                }
                if (!plan->has_value()) {
                    context_.journal.close(mark);
                    return std::nullopt;
                }
                const auto receipts = context_.receipts.mark();
                before();
                const auto applied = apply_plan(context_, **plan, frame);
                if (!applied) {
                    context_.receipts.truncate(receipts);
                    context_.journal.rollback(mark);
                    return applied.error();
                }
                if (*applied) {
                    context_.receipts.truncate(receipts);
                    context_.journal.rollback(mark);
                } else
                    context_.journal.close(mark);
                return std::nullopt;
            }

            std::optional<Failure> jobs() {
                const auto read = world_.read();
                struct Due {
                    Identity id;
                    std::uint32_t row;
                };
                std::vector<Due> conditional, ready;
                for (const auto row : read.jobs()) {
                    const auto core = read.job_core(row);
                    if (core.id > cutoff_)
                        continue;
                    if (config_.recipes()[config_.recipe(core.production)].run_while != 0)
                        conditional.push_back({core.id, row});
                    else if (read.job_clock(row).clock <= read.clock().timeline)
                        ready.push_back({core.id, row});
                }
                std::ranges::sort(conditional, {}, &Due::id);
                // The barrier decides every conditional Job before any credit or completion.
                std::vector<Due> runnable;
                for (const auto &job : conditional) {
                    const auto core = read.job_core(job.row);
                    const auto owner = read.item_row(core.owner);
                    const auto facts = frame(read, owner);
                    const auto result = evaluate_condition(
                        config_.recipes()[config_.recipe(core.production)].run_while,
                        {read, read, read, owner, core.owner, facts.origin, facts.author, false}
                    );
                    if (!result)
                        return result.error();
                    if (result->active)
                        runnable.push_back(job);
                }
                for (const auto &job : runnable) {
                    const auto clock = read.job_clock(job.row).clock;
                    if (clock > 0)
                        world_.write_job_clock(job.row, clock <= 100 ? 0 : clock - 100);
                    if (world_.read().job_clock(job.row).clock == 0)
                        ready.push_back(job);
                }
                std::ranges::sort(ready, {}, &Due::id);
                for (const auto &job : ready)
                    if (auto failure = complete(job.id))
                        return failure;
                return std::nullopt;
            }

            std::optional<Failure> complete(Identity id) {
                const auto read = world_.read();
                const auto row = read.job_row(id);
                if (row == no_row)
                    return std::nullopt;
                const auto core = read.job_core(row);
                const auto owner = read.item_row(core.owner);
                if (read.item_hold(owner) != 0)
                    return std::nullopt;
                const auto owner_core = read.item_core(owner);
                const JobCompleted completed{read.space(owner_core.space).id, id, core.owner,
                                             config_.items()[owner_core.definition].uid, core.production};
                const auto &line = *config_.recipes()[config_.recipe(core.production)].source;
                return attempt(
                    owner,
                    [&](const OutcomeFrame &frame) -> std::expected<std::optional<SelectedPlan>, Failure> {
                        auto plan = select_line(line.outcome, frame, context_.random);
                        if (!plan)
                            return std::unexpected{plan.error()};
                        // A completion always applies, even an empty plan: it reports and erases its Job.
                        return std::optional{std::move(*plan)};
                    },
                    // The completion reports before its effects and leaves the owner idle while they apply.
                    [&] {
                        context_.receipts.append({completed});
                        world_.erase_job(world_.read().job_row(id));
                    }
                );
            }

            std::optional<Failure> intervals() {
                const auto read = world_.read();
                const auto timeline = read.clock().timeline;
                std::vector<std::pair<Identity, std::uint32_t>> turns;
                // Placement order is nearly identity order, and most scheduled Items are due
                // on most steps: one ordered pass beats any agenda here.
                for (const auto row : read.items()) {
                    const auto core = read.item_core(row);
                    if (core.id > cutoff_ || !read.item_cell(row).has_schedule)
                        continue;
                    bool due = config_.items()[core.definition].timer_faulty;
                    for (std::uint32_t index = 0; !due && index < read.timer_count(row); ++index)
                        due = read.timer_at(row, index).deadline <= timeline;
                    if (due)
                        turns.emplace_back(core.id, row);
                }
                std::ranges::sort(turns);
                for (const auto &[id, row] : turns)
                    if (auto failure = turn(id, row))
                        return failure;
                return std::nullopt;
            }

            // An earlier turn of this step may have retired the Item: then its row names another or none.
            std::optional<Failure> turn(Identity id, std::uint32_t row) {
                if (world_.read().item_core(row).id != id)
                    return std::nullopt;
                const auto &definition = config_.items()[world_.read().item_core(row).definition];
                if (definition.timer_faulty)
                    return BareFailure{invalid_runtime};
                const auto timeline = world_.read().clock().timeline;
                std::vector<std::uint32_t> due;
                for (const auto index : definition.firing) {
                    const auto deadline = world_.read().timer_at(row, index).deadline;
                    if (deadline <= timeline) {
                        due.push_back(index);
                        world_.write_timer(row, index, deadline + definition.intervals[index].period_ms);
                    }
                }
                world_.set_step({World::Step::Phase::intervals, cutoff_, id});
                if (world_.read().item_hold(row) != 0)
                    return std::nullopt;
                const auto &source = *definition.source->interval;
                for (const auto index : due) {
                    if (world_.read().item_core(row).id != id)
                        break;
                    const auto &interval = source[definition.intervals[index].authored];
                    if (auto failure = attempt(
                            row,
                            [&](const OutcomeFrame &frame) -> std::expected<std::optional<SelectedPlan>, Failure> {
                                auto plan = select_interval(interval, frame, context_.random);
                                if (!plan)
                                    return std::unexpected{plan.error()};
                                if (!plan->packet && plan->effects.empty())
                                    return std::optional<SelectedPlan>{};
                                return std::optional{std::move(*plan)};
                            },
                            [] {}
                        ))
                        return failure;
                }
                return std::nullopt;
            }

            void atmospheres() {
                const auto read = world_.read();
                for (const auto row : read.atmospheres()) {
                    auto cell = read.atmosphere(row);
                    if (cell.from == 0 || read.space(row).id > cutoff_)
                        continue;
                    const double scaled = (cell.elapsed + 0.0375) * 10000.0;
                    const double lower = std::floor(scaled);
                    const double elapsed = (scaled - lower < 0.5 ? lower : lower + 1) / 10000.0;
                    if (elapsed >= cell.duration)
                        cell = {cell.atmosphere};
                    else
                        cell.elapsed = elapsed;
                    world_.set_atmosphere(row, cell);
                }
            }
        };
    } // namespace

    std::expected<std::uint64_t, Failure> advance(ApplyContext &context, std::uint64_t steps) {
        for (std::uint64_t step = 0; step < steps; ++step)
            if (auto failure = Step(context).run()) {
                context.world.set_step({});
                return std::unexpected{std::move(*failure)};
            }
        return 100 * steps;
    }
} // namespace serakki::inline next
