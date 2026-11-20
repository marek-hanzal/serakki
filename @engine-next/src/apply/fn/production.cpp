#include "apply/fn/production.hpp"

#include "apply/fn/retire.hpp"
#include "material/fn/match_materials.hpp"

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        std::expected<bool, Failure> gate(std::optional<Uid> condition, const ConditionFacts &facts) {
            if (condition.value_or(0) == 0)
                return true;
            const auto result = evaluate_condition(*condition, facts);
            if (!result)
                return std::unexpected{result.error()};
            return result->active;
        }
    } // namespace

    std::expected<Started, Failure> start_line(ApplyContext &context, std::uint32_t owner, std::uint32_t recipe,
                                               ConditionFacts facts) {
        auto &world = context.world;
        const auto &config = world.config();
        const auto &line = *config.recipes()[recipe].source;
        facts.author = world.read().item_core(owner).definition;
        const auto available = gate(line.available, facts);
        if (!available)
            return std::unexpected{available.error()};
        const auto runnable = gate(line.run_while, facts);
        if (!runnable)
            return std::unexpected{runnable.error()};
        if (std::ranges::any_of(line.input, [](const auto &input) { return input.quantity == 0; }))
            return std::unexpected{Failure{BareFailure{invalid_runtime}}};
        const auto read = world.read();
        if (read.item_hold(owner) != 0)
            return Started{0, Started::Refusal::held};
        if (const auto job = read.item_job(owner); job != 0)
            return Started{0, Started::Refusal::busy, job};
        if (!*available)
            return Started{0, Started::Refusal::available};
        if (!*runnable)
            return Started{0, Started::Refusal::run_while};
        const auto match = match_materials(read, owner, line.input);
        if (match.shortage)
            return Started{0, Started::Refusal::shortage, 0, *match.shortage};
        const auto core = read.item_core(owner);
        const auto space = read.space(core.space).id;
        const auto owner_uid = config.items()[core.definition].uid;
        const auto slot = context.receipts.append({});
        const auto id = context.issuer.issue();
        const auto clock = config.recipes()[recipe].run_while != 0 ? line.runtime_ms
                                                                   : read.clock().timeline + line.runtime_ms;
        world.append_job({id, core.id, line.uid}, {line.runtime_ms, clock});
        for (const auto &claim : match.claims) {
            const auto live = world.read();
            const auto item = live.item_core(claim.item);
            const auto cell = live.item_cell(claim.item);
            const Location location{live.space(item.space).id, {cell.x, cell.y}};
            const auto uid = config.items()[item.definition].uid;
            const auto destroyed = live.space_definition(live.places().current);
            Retired retired;
            retire_tree(world, claim.item, retired);
            append_retired(context.receipts, retired, item.id, destroyed);
            context.receipts.append({ItemConsumed{location.space, item.id, core.id, uid, location}});
        }
        context.receipts[slot] = {JobStarted{space, id, core.id, owner_uid, line.uid}};
        return Started{id};
    }

    Failure start_failure(const Started &started, Identity owner, Uid line) {
        FailureFields fields;
        switch (*started.refusal) {
        case Started::Refusal::held:
            fields.item_id = owner;
            return ReferencedFailure{item_held, std::move(fields)};
        case Started::Refusal::busy:
            fields.owner_item_id = owner;
            fields.job_ids = std::vector<Identity>{started.busy_job};
            return ReferencedFailure{job_owner_busy, std::move(fields)};
        case Started::Refusal::available:
        case Started::Refusal::run_while:
            fields.owner_item_id = owner;
            fields.production_uid = line;
            fields.reason = "disabled";
            return ReferencedFailure{line_run_unavailable, std::move(fields)};
        case Started::Refusal::shortage:
            fields.owner_item_id = owner;
            fields.production_uid = line;
            fields.reason = "input-unavailable";
            fields.input_index = started.shortage;
            return ReferencedFailure{line_run_unavailable, std::move(fields)};
        }
        std::unreachable();
    }

    bool cancel_job(ApplyContext &context, std::uint32_t job) {
        auto &world = context.world;
        const auto read = world.read();
        const auto core = read.job_core(job);
        const auto owner = read.item_row(core.owner);
        if (read.item_hold(owner) != 0)
            return false;
        const auto item = read.item_core(owner);
        const auto space = read.space(item.space).id;
        world.erase_job(job);
        context.receipts.append({JobAborted{space, core.id, core.owner, read.config().items()[item.definition].uid,
                                            core.production, JobAbortReason::player_cancelled}});
        return true;
    }
} // namespace serakki::inline next
