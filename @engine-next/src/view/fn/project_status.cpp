#include "view/fn/project_status.hpp"

#include "failure/constant/failure_code.hpp"
#include "view/fn/item_view.hpp"

namespace serakki::inline next {
    namespace {
        AvailabilityBlocker blocker(const ConditionResult &result) {
            const auto witness = witness_of(result);
            return {witness.condition_uid, witness.rule_set_uid, witness.rule_index, witness.has_hint};
        }
    } // namespace

    std::expected<ProductionStatus, Failure> project_status(const WorldRead &read, Identity owner) {
        const auto row = read.item_row(owner);
        if (row == no_row) {
            FailureFields fields;
            fields.item_id = owner;
            return std::unexpected{Failure{ReferencedFailure{failure_code::item_not_found, std::move(fields)}}};
        }
        const auto &config = read.config();
        const auto &item = *config.items()[read.item_core(row).definition].source;
        ProductionStatus status{owner, item.uid, read.location(row)};
        const auto job = read.item_job(row);
        if (job != 0) {
            const auto job_row = read.job_row(job);
            const auto production = read.job_core(job_row).production;
            const auto &line = *config.recipes()[config.recipe(production)].source;
            const auto runnable = item_gate(read, row, line.run_while, true);
            if (!runnable)
                return std::unexpected{runnable.error()};
            const auto remaining = read.job_remaining(job_row);
            JobStatusView view{job, production, read.job_clock(job_row).duration_ms, remaining};
            view.status = !runnable->active ? WorkStatus::paused
                          : remaining > 0   ? WorkStatus::running
                                            : WorkStatus::awaiting_outcome;
            view.can_continue = runnable->active;
            if (!runnable->active)
                view.blockers.push_back(blocker(*runnable));
            status.jobs.push_back(std::move(view));
        }
        if (!item.production)
            return status;
        const bool unheld = read.item_hold(row) == 0;
        for (const auto &line : item.production->lines) {
            const auto available = item_gate(read, row, line.available, true);
            if (!available)
                return std::unexpected{available.error()};
            const auto runnable = item_gate(read, row, line.run_while, true);
            if (!runnable)
                return std::unexpected{runnable.error()};
            const auto readiness = inspect_line(read, row, line);
            if (!readiness)
                return std::unexpected{readiness.error()};
            const auto shown = item_gate(read, row, line.visible, false);
            if (!shown)
                return std::unexpected{shown.error()};
            LineStatus view{line.uid, shown->active, unheld && available->active && runnable->active,
                            line.runtime_ms};
            std::vector<StartBlocker> missing;
            for (std::uint64_t index = 0; index < line.input.size(); ++index) {
                const auto assigned = readiness->assigned[index];
                const auto quantity = line.input[index].quantity;
                view.inputs.push_back({index, assigned == quantity, assigned, quantity - assigned});
                if (assigned != quantity)
                    missing.emplace_back(MissingMaterialBlocker{index, quantity - assigned});
            }
            view.inputs_ready = missing.empty();
            if (!available->active)
                view.rule_blockers.push_back(blocker(*available));
            if (!runnable->active)
                view.rule_blockers.push_back(blocker(*runnable));
            view.start.allowed = view.enabled && missing.empty() && job == 0;
            for (const auto &rule : view.rule_blockers)
                view.start.blockers.emplace_back(rule);
            for (auto &entry : missing)
                view.start.blockers.push_back(std::move(entry));
            if (job != 0)
                view.start.blockers.emplace_back(OwnerBusyBlocker{});
            status.lines.push_back(std::move(view));
        }
        return status;
    }
} // namespace serakki::inline next
