#include "production/service/production.hpp"

#include <stdexcept>
#include <utility>

namespace serakki::next {
std::expected<JobHandle, StartRefusal> Production::start(World &world, ReceiptArena &receipts,
                                                         ItemHandle owner, CatalogSlot recipe_slot,
                                                         const FrameFacts &facts) {
    const auto current = world.read();
    const auto owner_id = current.item_id(owner);
    if (!owner_id)
        throw Failure(FailureTag::item, {{"itemId", facts.subject_id}},
                      "Production owner is missing.");
    const auto definition = current.item_definition_slot(owner);
    const auto &recipe = catalog_.recipe_at(recipe_slot);
    if (recipe.owner != definition)
        throw Failure(FailureTag::recipe, {{"itemId", owner_id}, {"productionUid", recipe.uid}},
                      "Production recipe is missing.");
    auto gates = facts;
    gates.author = {catalog_.item_at(definition).uid, definition};
    const bool available =
        !recipe.available.uid || conditions_.evaluate(recipe.available, gates).active;
    const bool run_while =
        !recipe.run_while.uid || conditions_.evaluate(recipe.run_while, gates).active;
    materials_.admit(recipe);
    if (current.hold(owner))
        return std::unexpected(StartRefusal{StartBlock::held, owner_id, recipe.uid});
    if (const auto job = current.item_job(owner))
        return std::unexpected(StartRefusal{StartBlock::busy, owner_id, recipe.uid, job->id});
    if (!available)
        return std::unexpected(StartRefusal{StartBlock::available, owner_id, recipe.uid});
    if (!run_while)
        return std::unexpected(StartRefusal{StartBlock::run_while, owner_id, recipe.uid});
    const auto shortage = materials_.resolve_admitted(current, owner, recipe);
    if (shortage)
        return std::unexpected(
            StartRefusal{StartBlock::shortage, owner_id, recipe.uid, 0, *shortage});

    const auto origin = current.location(owner);
    const auto prefix = receipts.reserve();
    const auto job = world.create_job(owner, recipe_slot);
    pay(world, receipts, owner_id);
    // Board-local roots cannot contain one another or their consumer in an
    // acyclic World. Payment has no authored dispatch or callback that could
    // invalidate that cohort after its complete admission.
    if (!world.read().find_job(job.id))
        throw std::logic_error("Board material cleanup destroyed its admitted consumer.");
    receipts.fill<WorkRecord>(prefix,
                              WorkRecord{WorkEvent::admitted, origin.space, job.id, owner_id,
                                         catalog_.item_at(definition).uid, recipe.uid});
    return job;
}
void Production::pay(World &world, ReceiptArena &receipts, Identity consumer) {
    for (const auto &claim : materials_.claims()) {
        const auto current = world.read();
        if (current.item_id(claim.item) != claim.id || current.hold(claim.item))
            throw std::logic_error("A completely admitted Board material cohort became stale.");
        const auto location = current.location(claim.item);
        const auto definition = current.item_definition(claim.item);
        DefinitionId destroyed = 0;
        if (const auto room = current.find_room(current.current_space()))
            destroyed = catalog_.space_at(current.room_active_definition(*room)).uid;
        auto removed = world.retire_item_tree(claim.item);
        for (const auto &work : removed.aborted_jobs)
            if (work.job.owner == claim.id)
                receipts.append<WorkRecord>(WorkRecord{WorkEvent::owner_removed, work.space,
                                                       work.job.id, work.job.owner,
                                                       work.owner_definition, work.job.recipe});
        if (removed.evacuated_from)
            receipts.append<NavigationRecord>(
                NavigationRecord{removed.evacuated_from, removed.evacuated_to, destroyed});
        for (auto &item : removed.items) {
            const auto captured = receipts.capture(std::move(item));
            receipts.append<RemovalRecord>(RemovalRecord{captured});
        }
        receipts.append<ConsumptionRecord>(
            ConsumptionRecord{location.space, claim.id, consumer, definition, location});
    }
}
Failure start_error(StartRefusal refusal) {
    switch (refusal.block) {
    case StartBlock::held:
        return Failure(FailureTag::held, {{"itemId", refusal.owner}},
                       "The Item is held by an interaction.");
    case StartBlock::busy:
        return Failure(FailureTag::busy,
                       {{"ownerItemId", refusal.owner},
                        {"jobIds", nlohmann::ordered_json::array({refusal.job})}},
                       "Production owner already has paid work.");
    case StartBlock::available:
    case StartBlock::run_while:
        return Failure(FailureTag::run_gate,
                       {{"ownerItemId", refusal.owner},
                        {"productionUid", refusal.recipe},
                        {"reason", "disabled"}},
                       "Production cannot start.");
    case StartBlock::shortage:
        return Failure(FailureTag::run_gate,
                       {{"ownerItemId", refusal.owner},
                        {"productionUid", refusal.recipe},
                        {"reason", "input-unavailable"},
                        {"inputIndex", refusal.input_index}},
                       "Production cannot start.");
    }
    std::unreachable();
}
} // namespace serakki::next
