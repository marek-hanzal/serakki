#include "view/fn/project_detail.hpp"

#include "checkpoint/fn/world_image.hpp"
#include "failure/constant/failure_code.hpp"
#include "view/fn/item_view.hpp"

#include <algorithm>

namespace serakki::inline next {
    namespace {
        struct WatchedJob {
            Identity id = 0;
            Uid production = 0;
            std::uint64_t remaining = 0, duration = 0;
        };

        // One Line as the Detail of its owner sees it; a removed owner has no gates.
        struct LineState {
            const config::ProductionLine *line = nullptr;
            bool visible = true, gate_enabled = false, enabled = false, paid = false;
            bool material_ready = false, play_ready = false, can_cancel = false;
            std::optional<MaterialMatch> readiness;
            std::optional<Witness> blocking_hint;
            const WatchedJob *work = nullptr;
        };

        std::expected<LineState, Failure> line_state(const WorldRead &read, std::optional<std::uint32_t> owner,
                                                     const config::ProductionLine &line, const WatchedJob *job,
                                                     config::ItemUi ui) {
            LineState state{&line};
            state.paid = job && job->production == line.uid;
            if (!owner)
                return state;
            const auto visible = item_gate(read, *owner, line.visible, false);
            if (!visible)
                return std::unexpected{visible.error()};
            const auto available = item_gate(read, *owner, line.available, true);
            if (!available)
                return std::unexpected{available.error()};
            const auto runnable = item_gate(read, *owner, line.run_while, true);
            if (!runnable)
                return std::unexpected{runnable.error()};
            if (visible->active || ui != config::ItemUi::production) {
                auto readiness = inspect_line(read, *owner, line);
                if (!readiness)
                    return std::unexpected{readiness.error()};
                state.readiness = std::move(*readiness);
            }
            const bool unheld = read.item_hold(*owner) == 0;
            state.visible = visible->active;
            state.gate_enabled = (state.paid || available->active) && runnable->active;
            state.enabled = unheld && state.visible && state.gate_enabled;
            state.material_ready = state.readiness && !state.readiness->shortage;
            state.play_ready = unheld && state.visible && available->active && runnable->active &&
                               state.material_ready && read.item_job(*owner) == 0;
            state.can_cancel = state.enabled && ui == config::ItemUi::production && state.paid;
            if (state.visible && state.paid)
                state.work = job;
            const auto &blocking = !state.paid && !available->active ? *available : *runnable;
            if (state.visible && !blocking.active && blocking.has_hint)
                state.blocking_hint = witness_of(blocking);
            return state;
        }

        LineView line_view(const LineState &state) {
            const auto &line = *state.line;
            LineView view{line.uid, state.enabled, line.runtime_ms, state.material_ready, state.play_ready,
                          {state.can_cancel}, {}, {}, state.blocking_hint};
            if (const auto *job = state.work) {
                const auto status = !state.gate_enabled ? WorkStatus::paused
                                    : job->remaining > 0 ? WorkStatus::running
                                                         : WorkStatus::awaiting_outcome;
                view.work = {status, job->id, job->remaining, job->duration};
            }
            for (std::uint64_t index = 0; index < line.input.size(); ++index) {
                LineInput input{index, state.paid};
                if (state.paid)
                    input.ready = true;
                else if (state.readiness) {
                    input.available_quantity = state.readiness->assigned[index];
                    input.ready = state.readiness->assigned[index] == line.input[index].quantity;
                }
                view.inputs.push_back(input);
            }
            return view;
        }

        CounterView counter_view(Uid uid, const CounterState &state) {
            return {uid, state.value, state.min, state.max};
        }
    } // namespace

    std::expected<Detail, Failure> project_detail(const WorldRead &read, std::uint64_t watch,
                                                  const DetailSubject &subject) {
        const auto &config = read.config();
        const auto row = subject.removed ? no_row : read.item_row(subject.item);
        if (!subject.removed && row == no_row)
            return Detail{watch, UnavailableTarget{}};
        const std::optional<std::uint32_t> owner = row == no_row ? std::nullopt : std::optional{row};
        const auto definition =
            owner ? read.item_core(row).definition : config.item(subject.removed->item_uid);
        if (definition == absent_slot) {
            FailureFields fields;
            fields.item_uid = subject.removed->item_uid;
            return std::unexpected{Failure{ReferencedFailure{failure_code::item_not_found, std::move(fields)}}};
        }
        const auto &item = *config.items()[definition].source;
        Detail detail{watch};
        std::optional<WatchedJob> job;
        if (owner)
            if (const auto id = read.item_job(row); id != 0) {
                const auto job_row = read.job_row(id);
                job = WatchedJob{id, read.job_core(job_row).production, read.job_remaining(job_row),
                                 read.job_clock(job_row).duration_ms};
            }
        std::vector<LineState> states;
        if ((item.ui == config::ItemUi::production || item.ui == config::ItemUi::action) && item.production)
            for (const auto &line : item.production->lines) {
                auto state = line_state(read, owner, line, job ? &*job : nullptr, item.ui);
                if (!state)
                    return std::unexpected{state.error()};
                states.push_back(std::move(*state));
            }
        if (owner) {
            const auto material = item_material(read, row);
            if (!material)
                return std::unexpected{material.error()};
            detail.material_uid.value = *material;
            detail.target = LiveTarget{read.item_core(row).id, item.uid, read.location(row)};
            if (const auto captured = capture_item(read, row, false); captured.counters)
                for (const auto &[uid, counter] : captured.counters->entries)
                    detail.counters.push_back(counter_view(uid, counter));
            if (job)
                detail.active_job = ActiveJob{job->id, job->remaining, job->duration};
        } else {
            detail.material_uid.value = item.artwork.material_uid;
            detail.target = RemovedTarget{subject.removed->id, item.uid, subject.removed_at};
            if (subject.removed->counters)
                for (const auto &[uid, counter] : subject.removed->counters->entries)
                    detail.counters.push_back(counter_view(uid, counter));
        }
        const std::size_t lines = item.production ? item.production->lines.size() : 0;
        const bool action = item.ui == config::ItemUi::action && lines == 1;
        const bool displayed = std::ranges::any_of(states, &LineState::visible);
        if (item.ui == config::ItemUi::action && !action)
            states.clear();
        if (!action) {
            std::erase_if(states, [](const LineState &state) { return !state.visible; });
            std::ranges::stable_sort(states, std::greater{}, &LineState::gate_enabled);
        }
        if (action && !states.empty())
            detail.action_line.value = line_view(states.front());
        if (!action || displayed)
            for (const auto &state : states)
                detail.lines.push_back(line_view(state));
        detail.can_make = owner && !job && std::ranges::any_of(states, [](const LineState &state) {
                              return state.visible && state.play_ready;
                          });
        return detail;
    }
} // namespace serakki::inline next
