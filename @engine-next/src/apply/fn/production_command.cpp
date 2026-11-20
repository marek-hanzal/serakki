#include "apply/fn/production_command.hpp"

#include "apply/fn/production.hpp"

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        Failure referenced(std::uint32_t code, Identity item, std::optional<Uid> line = std::nullopt) {
            FailureFields fields;
            fields.item_id = item;
            fields.production_uid = line;
            return ReferencedFailure{code, std::move(fields)};
        }

        // The owner's own Line with this UID, or `absent_slot`.
        std::uint32_t line_of(const Config &config, std::uint32_t owner, Uid line) {
            const auto recipe = config.recipe(line);
            return recipe != absent_slot && config.recipes()[recipe].owner == owner ? recipe : absent_slot;
        }

        ConditionFacts facts(const WorldRead &read, std::uint32_t owner) {
            const auto core = read.item_core(owner);
            const auto cell = read.item_cell(owner);
            return {read, read, read, owner, core.id, Location{read.space(core.space).id, {cell.x, cell.y}},
                    core.definition, false};
        }

        std::expected<bool, Failure> gate(std::optional<Uid> condition, const ConditionFacts &facts) {
            if (condition.value_or(0) == 0)
                return true;
            const auto result = evaluate_condition(*condition, facts);
            if (!result)
                return std::unexpected{result.error()};
            return result->active;
        }

        JobState job_state(const WorldRead &read, Identity job) {
            const auto row = read.job_row(job);
            const auto core = read.job_core(row);
            const auto clock = read.job_clock(row);
            const auto &config = read.config();
            const bool conditional = config.recipes()[config.recipe(core.production)].run_while != 0;
            const auto timeline = read.clock().timeline;
            return {core.id, core.owner, core.production, clock.duration_ms,
                    conditional ? clock.clock : clock.clock > timeline ? clock.clock - timeline : 0};
        }

        std::expected<JobState, Failure> start(ApplyContext &context, std::uint32_t owner, std::uint32_t recipe,
                                               Identity owner_id, Uid line) {
            const auto read = context.world.read();
            const auto started = start_line(context, owner, recipe, facts(read, owner));
            if (!started)
                return std::unexpected{started.error()};
            if (started->refusal)
                return std::unexpected{start_failure(*started, owner_id, line)};
            return job_state(context.world.read(), started->job);
        }

        // Whether a player may run or cancel this Line now. A cancel names the
        // Job: it must be the owner's Job of this Line, only production Items
        // cancel, and only runWhile decides once the Job is paid.
        std::expected<bool, Failure> control(const WorldRead &read, std::uint32_t owner, std::uint32_t recipe,
                                             Identity job) {
            const auto &config = read.config();
            const auto core = read.item_core(owner);
            const auto &item = config.items()[core.definition];
            const auto &line = *config.recipes()[recipe].source;
            const auto ui = item.source->ui;
            if (ui == config::ItemUi::detail)
                return false;
            if (ui == config::ItemUi::action) {
                const auto &lines = item.source->production;
                if (!lines || lines->lines.size() != 1 || lines->lines.front().uid != line.uid)
                    return false;
            }
            if (job != 0 && ui != config::ItemUi::production)
                return false;
            const auto owner_facts = facts(read, owner);
            const auto visible = gate(line.visible, owner_facts);
            if (!visible || !*visible)
                return visible;
            const auto owned = read.item_job(owner);
            if (job != 0 && (owned != job || read.job_core(read.job_row(job)).production != line.uid))
                return false;
            if (read.item_hold(owner) != 0)
                return false;
            const bool paid = owned != 0 && read.job_core(read.job_row(owned)).production == line.uid;
            if (!paid) {
                const auto available = gate(line.available, owner_facts);
                if (!available || !*available)
                    return available;
            }
            return gate(line.run_while, owner_facts);
        }

        // The Board Item the player meant: present with this definition at this cell.
        std::uint32_t identified(const WorldRead &read, Identity owner, Uid owner_uid, const Location &location) {
            const auto row = read.item_row(owner);
            if (row == no_row)
                return no_row;
            const auto core = read.item_core(row);
            const auto cell = read.item_cell(row);
            if (read.config().items()[core.definition].uid != owner_uid || read.space(core.space).id != location.space ||
                cell.x != location.position.x || cell.y != location.position.y)
                return no_row;
            return row;
        }
    } // namespace

    std::expected<JobState, Failure> tool_start(ApplyContext &context, Identity owner, Uid line) {
        const auto read = context.world.read();
        const auto row = read.item_row(owner);
        if (row == no_row) {
            FailureFields fields;
            fields.item_id = owner;
            return std::unexpected{Failure{ReferencedFailure{item_not_found, std::move(fields)}}};
        }
        const auto recipe = line_of(read.config(), read.item_core(row).definition, line);
        if (recipe == absent_slot)
            return std::unexpected{referenced(production_line_not_found, owner, line)};
        return start(context, row, recipe, owner, line);
    }

    std::expected<bool, Failure> tool_cancel(ApplyContext &context, Identity owner, Identity job) {
        const auto read = context.world.read();
        const auto row = read.job_row(job);
        if (row == no_row || read.job_core(row).owner != owner)
            return false;
        if (!cancel_job(context, row)) {
            FailureFields fields;
            fields.item_id = owner;
            return std::unexpected{Failure{ReferencedFailure{item_held, std::move(fields)}}};
        }
        return true;
    }

    std::expected<JobState, Failure> player_start(ApplyContext &context, Identity owner, Uid owner_uid,
                                                  const Location &location, Uid line) {
        const auto read = context.world.read();
        const auto row = identified(read, owner, owner_uid, location);
        if (row == no_row)
            return std::unexpected{referenced(board_item_reference_conflict, owner)};
        const auto recipe = line_of(read.config(), read.item_core(row).definition, line);
        if (recipe == absent_slot)
            return std::unexpected{referenced(control_unavailable, owner, line)};
        const auto allowed = control(read, row, recipe, 0);
        if (!allowed)
            return std::unexpected{allowed.error()};
        if (!*allowed)
            return std::unexpected{referenced(control_unavailable, owner, line)};
        return start(context, row, recipe, owner, line);
    }

    std::expected<ActivationResult, Failure> activate_item(ApplyContext &context, const ItemReference &item) {
        const auto read = context.world.read();
        const auto &config = read.config();
        const auto row = read.item_row(item.item);
        if (row == no_row || !seen_as(read, row, item.uid, item.location))
            return ActivationResult::stale;
        const auto &definition = config.items()[read.item_core(row).definition];
        const auto &production = definition.source->production;
        if (definition.source->trigger == config::ItemTrigger::open || !production || production->lines.size() != 1)
            return ActivationResult::open_detail;
        const auto &line = production->lines.front();
        const auto owner_facts = facts(read, row);
        const auto visible = gate(line.visible, owner_facts);
        if (!visible)
            return std::unexpected{visible.error()};
        if (!*visible)
            return ActivationResult::open_detail;
        const auto started = start_line(context, row, config.recipe(line.uid), owner_facts);
        if (!started)
            return std::unexpected{started.error()};
        if (!started->refusal)
            return ActivationResult::accepted;
        if (*started->refusal == Started::Refusal::held)
            return std::unexpected{refusal::held(item.item)};
        return ActivationResult::open_detail;
    }

    std::expected<bool, Failure> player_cancel(ApplyContext &context, Identity owner, Uid owner_uid,
                                               const Location &location, Identity job) {
        const auto read = context.world.read();
        const auto job_row = read.job_row(job);
        if (job_row == no_row || read.job_core(job_row).owner != owner)
            return false;
        const auto row = identified(read, owner, owner_uid, location);
        if (row == no_row)
            return std::unexpected{referenced(board_item_reference_conflict, owner)};
        const auto line = read.job_core(job_row).production;
        const auto recipe = line_of(read.config(), read.item_core(row).definition, line);
        if (recipe == absent_slot)
            return std::unexpected{referenced(control_unavailable, owner, line)};
        const auto allowed = control(read, row, recipe, job);
        if (!allowed)
            return std::unexpected{allowed.error()};
        if (!*allowed)
            return std::unexpected{referenced(control_unavailable, owner, line)};
        static_cast<void>(cancel_job(context, job_row));
        return true;
    }
} // namespace serakki::inline next
