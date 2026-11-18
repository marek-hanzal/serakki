#include "game_view/service/game_view.hpp"
#include "game_error/error/failure.hpp"
#include <algorithm>
#include <cmath>
#include <unordered_set>
#include <utility>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
template <typename T> const T &admitted(const Prepared<T> &value) {
    if (!value)
        throw Failure(FailureCode::runtime, value.error().message);
    return *value;
}
Json location(BoardLocation value) {
    return {{"space", value.space}, {"position", {{"x", value.x}, {"y", value.y}}}};
}
Json item_value(const CapturedItem &item) {
    Json value{{"id", item.id}, {"revision", item.revision}};
    if (item.hold)
        value["itemHoldId"] = item.hold;
    value["itemUid"] = item.definition;
    value["location"] = location(item.location);
    if (item.counters) {
        auto counters = Json::object();
        for (const auto &entry : *item.counters) {
            Json counter{{"value", entry.state.value.number()}};
            if (entry.state.bounds.present & CounterBounds::has_minimum)
                counter["min"] = entry.state.bounds.minimum / 100.0;
            if (entry.state.bounds.present & CounterBounds::has_maximum)
                counter["max"] = entry.state.bounds.maximum / 100.0;
            counters[std::to_string(entry.uid)] = std::move(counter);
        }
        value["counters"] = std::move(counters);
    }
    if (item.schedule) {
        auto schedule = Json::object();
        for (const auto &entry : *item.schedule)
            schedule[std::to_string(entry.uid)] = {{"remainingMs", entry.remaining_ms}};
        value["schedule"] = std::move(schedule);
    }
    return value;
}
Json job_value(PaidJob job) {
    return {{"id", job.id},
            {"ownerItemId", job.owner},
            {"productionUid", job.recipe},
            {"durationMs", job.duration_ms},
            {"remainingMs", job.remaining_ms}};
}
std::string_view work_status(std::uint64_t remaining, bool runnable) {
    return !runnable ? "paused" : remaining ? "running" : "awaiting-outcome";
}
Json witness(const ConditionResult &gate) {
    if (!gate.condition_uid || gate.witness.rule_index == missing_catalog_slot)
        throw std::logic_error("A failed Condition lost its exact primitive witness.");
    Json result{{"conditionUid", gate.condition_uid},
                {"ruleIndex", gate.witness.rule_index},
                {"hasHint", gate.has_hint}};
    if (gate.witness.group_uid)
        result["ruleSetUid"] = gate.witness.group_uid;
    return result;
}
void blockers(Json &output, const ConditionResult &gate) {
    if (gate.active)
        return;
    auto result = witness(gate);
    result["type"] = "availability-unmet";
    output.push_back(std::move(result));
}
bool selected(const CatalogItem &item, const Selector &selector) {
    switch (selector.kind) {
    case SelectorKind::any:
        return true;
    case SelectorKind::item:
        return item.uid == selector.definition.uid;
    case SelectorKind::group:
        return std::ranges::any_of(
            item.groups, [&](const auto &group) { return group.uid == selector.definition.uid; });
    }
    std::unreachable();
}
bool contacts(const CatalogItem &source, const CatalogItem &target) {
    for (const auto &rule : admitted(source.interactions)) {
        const auto &header = admitted(rule.header);
        if (header.on == ContactOn::apply && selected(target, header.selector))
            return true;
    }
    for (const auto &rule : admitted(target.interactions)) {
        const auto &header = admitted(rule.header);
        if (header.on == ContactOn::receive && selected(source, header.selector))
            return true;
    }
    return false;
}
} // namespace

ConditionResult GameView::gate(const WorldRead &read, ItemHandle owner, CatalogReference condition,
                               bool explain) {
    if (!condition.uid)
        return {true, 0, {}, false};
    const auto definition = read.item_definition_slot(owner);
    return conditions_.evaluate(condition,
                                {read,
                                 SelfReceipt{read, owner},
                                 read.item_id(owner),
                                 read.location(owner),
                                 read,
                                 {read.item_definition(owner), definition}},
                                explain);
}
DefinitionId GameView::material(const WorldRead &read, ItemHandle owner) {
    const auto &item = catalog_.item_at(read.item_definition_slot(owner));
    const auto &artwork = admitted(item.artwork);
    for (const auto &alternative : artwork.alternatives)
        if (gate(read, owner, alternative.condition, false).active)
            return alternative.material;
    return artwork.material;
}
bool GameView::shortcut(const WorldRead &read, ItemHandle owner) {
    const auto &item = catalog_.item_at(read.item_definition_slot(owner));
    if (admitted(item.trigger) == ItemTrigger::open || item.recipes.size() != 1)
        return false;
    const auto &line = catalog_.recipe_at(item.recipes.front());
    // Match the ordinary primary-action read's condition/material ordering.
    const auto available = gate(read, owner, line.available, false);
    const auto run = gate(read, owner, line.run_while, false);
    const auto inputs = materials_.inspect(read, owner, line);
    const auto visible = gate(read, owner, line.visible, false);
    return visible.active && available.active && run.active && !read.hold(owner) &&
           !read.item_job(owner) &&
           std::ranges::all_of(inputs, &MaterialAllocator::Availability::ready);
}
bool GameView::control_enabled(const WorldRead &read, ItemHandle owner, CatalogSlot recipe,
                               std::optional<Identity> job) {
    const auto &item = catalog_.item_at(read.item_definition_slot(owner));
    const auto ui = admitted(item.ui);
    if (ui == ItemUi::detail ||
        (ui == ItemUi::action && (item.recipes.size() != 1 || item.recipes.front() != recipe)))
        return false;
    const auto &line = catalog_.recipe_at(recipe);
    if (line.owner != item.slot || (job && ui != ItemUi::production) ||
        !gate(read, owner, line.visible, false).active)
        return false;
    const auto active = read.item_job(owner);
    if (job && (!active || read.job(*active).id != *job || read.job(*active).recipe != line.uid))
        return false;
    if (read.hold(owner))
        return false;
    const bool paid = active && read.job(*active).recipe == line.uid;
    return (paid || gate(read, owner, line.available, false).active) &&
           gate(read, owner, line.run_while, false).active;
}
Json GameView::board(const WorldRead &read, Identity space, std::uint64_t epoch,
                     const Json &notice) {
    const auto room = read.find_room(space);
    if (!room)
        throw Failure(FailureTag::space, {{"space", space}}, "Board Space is missing.");
    const auto &definition = catalog_.space_at(read.room_active_definition(*room));
    auto actors = Json::array();
    for (auto item = read.first_item(*room); item.slot != no_slot;
         item = read.next_local_item(item)) {
        const auto point = read.location(item);
        Json actor{{"id", read.item_id(item)},
                   {"itemUid", read.item_definition(item)},
                   {"position", {{"x", point.x}, {"y", point.y}}}};
        const auto handle = read.item_job(item);
        bool running = false;
        if (handle) {
            const auto job = read.job(*handle);
            const auto recipe = catalog_.recipe_slot(read.item_definition_slot(item), job.recipe);
            if (recipe == missing_catalog_slot)
                throw Failure(FailureTag::recipe,
                              {{"itemId", read.item_id(item)}, {"productionUid", job.recipe}},
                              "Live Job recipe is missing.");
            running = gate(read, item, catalog_.recipe_at(recipe).run_while, false).active &&
                      job.duration_ms > 0;
            if (job.duration_ms > 0)
                actor["progressRatio"] = std::clamp(1.0 - static_cast<double>(job.remaining_ms) /
                                                              static_cast<double>(job.duration_ms),
                                                    0.0, 1.0);
        }
        actor["materialUid"] = material(read, item);
        actor["running"] = running;
        actor["shortcutAvailable"] = shortcut(read, item);
        actors.push_back(std::move(actor));
    }
    const auto override = read.atmosphere(*room);
    const auto environment = override ? override->target : definition.atmosphere.uid;
    Json atmosphere{{"atmosphereUid", environment ? Json(environment) : Json(nullptr)}};
    if (override && override->transition)
        atmosphere["transition"] = {
            {"progress", override->transition->elapsed / override->transition->duration},
            {"fromAtmosphereUid", override->transition->from}};
    return {{"boardEpoch", epoch},         {"space", space},
            {"spaceUid", definition.uid},  {"navigationNotice", notice},
            {"actors", std::move(actors)}, {"environment", std::move(atmosphere)}};
}
GameView::LineState GameView::detail_line(const WorldRead &read, const CatalogItem &item,
                                          const CatalogRecipe &line,
                                          std::optional<ItemHandle> owner,
                                          std::optional<PaidJob> active) {
    const bool paid = active && active->recipe == line.uid;
    ConditionResult visibility{true, 0, {}, false}, available{false, 0, {}, false},
        run{false, 0, {}, false};
    std::optional<std::vector<MaterialAllocator::Availability>> readiness;
    if (owner) {
        visibility = gate(read, *owner, line.visible, false);
        available = gate(read, *owner, line.available, true);
        run = gate(read, *owner, line.run_while, true);
        if (visibility.active || admitted(item.ui) != ItemUi::production)
            readiness = materials_.inspect(read, *owner, line);
    }
    const bool enabled = owner && (paid || available.active) && run.active;
    const bool controllable = owner && !read.hold(*owner) && visibility.active && enabled;
    const bool material_ready =
        readiness && std::ranges::all_of(*readiness, &MaterialAllocator::Availability::ready);
    const bool play_ready = owner && !read.hold(*owner) && visibility.active && available.active &&
                            run.active && material_ready && !active;
    Json inputs = Json::array();
    for (std::size_t index = 0; index < line.materials.size(); ++index) {
        Json input{{"inputIndex", index}, {"paid", paid}};
        if (paid)
            input["ready"] = true;
        else if (readiness) {
            input["availableQuantity"] = (*readiness)[index].available;
            input["ready"] = (*readiness)[index].ready;
        }
        inputs.push_back(std::move(input));
    }
    Json work{{"status", "idle"}};
    if (visibility.active && paid) {
        work = {{"status", work_status(active->remaining_ms, enabled)},
                {"jobId", active->id},
                {"remainingMs", active->remaining_ms},
                {"durationMs", active->duration_ms}};
    }
    Json value{{"productionUid", line.uid},
               {"enabled", controllable},
               {"runtimeMs", line.duration_ms},
               {"materialVisualAvailable", material_ready},
               {"playReady", play_ready},
               {"controls",
                {{"canCancel", controllable && admitted(item.ui) == ItemUi::production && paid}}},
               {"work", std::move(work)},
               {"inputs", std::move(inputs)}};
    const auto &blocking = !paid && !available.active ? available : run;
    if (visibility.active && !blocking.active && blocking.has_hint)
        value["blockingHint"] = witness(blocking);
    return {std::move(value), visibility.active, enabled, play_ready};
}
Json GameView::detail(const WorldRead &read, std::uint64_t watch, const DetailSubject &subject) {
    const auto live = subject.removed ? std::optional<ItemHandle>{} : read.find_item(subject.item);
    if (!live && !subject.removed)
        return {{"watchId", watch},       {"target", {{"kind", "unavailable"}}},
                {"materialUid", nullptr}, {"counters", Json::array()},
                {"actionLine", nullptr},  {"canMake", false},
                {"lines", Json::array()}};
    const auto *retained = subject.removed ? &*subject.removed : nullptr;
    const auto identity = live ? read.item_id(*live) : retained->id;
    const auto definition = live ? read.item_definition(*live) : retained->definition;
    const auto *item = catalog_.item(definition);
    if (!item)
        throw Failure(FailureTag::item, {{"itemUid", definition}}, "Detail Item is missing.");
    const auto ui = admitted(item->ui);
    std::optional<PaidJob> job;
    if (live)
        if (const auto handle = read.item_job(*live))
            job = read.job(*handle);
    std::vector<LineState> states;
    if (ui == ItemUi::production || ui == ItemUi::action)
        for (const auto slot : item->recipes)
            states.push_back(detail_line(read, *item, catalog_.recipe_at(slot), live, job));
    const bool action = ui == ItemUi::action && item->recipes.size() == 1;
    const bool displayed = std::ranges::any_of(states, &LineState::visible);
    if (ui == ItemUi::action && !action)
        states.clear();
    if (!action) {
        std::erase_if(states, [](const auto &state) { return !state.visible; });
        std::ranges::stable_sort(states, [](const auto &left, const auto &right) {
            return left.enabled && !right.enabled;
        });
    }
    Json lines = Json::array();
    bool can_make = false;
    for (auto &state : states) {
        can_make = can_make || (state.visible && state.play_ready);
        lines.push_back(std::move(state.value));
    }
    Json target = live ? Json{{"kind", "live"},
                              {"itemId", identity},
                              {"itemUid", definition},
                              {"location", location(read.location(*live))}}
                       : Json{{"kind", "removed"},
                              {"itemId", identity},
                              {"itemUid", definition},
                              {"removedAtSequence", subject.removed_at}};
    Json counters = Json::array();
    const auto append_counter = [&](const NamedCounter &entry) {
        Json value{{"uid", entry.uid}, {"value", entry.state.value.number()}};
        if (entry.state.bounds.present & CounterBounds::has_minimum)
            value["min"] = entry.state.bounds.minimum / 100.0;
        if (entry.state.bounds.present & CounterBounds::has_maximum)
            value["max"] = entry.state.bounds.maximum / 100.0;
        counters.push_back(std::move(value));
    };
    if (live)
        for (auto member = read.first_counter(*live); member != no_slot;
             member = read.next_counter(member))
            append_counter(read.counter_member(*live, member));
    else if (retained->counters)
        for (const auto &entry : *retained->counters)
            append_counter(entry);
    Json result{{"watchId", watch},
                {"target", std::move(target)},
                {"materialUid", live ? material(read, *live) : admitted(item->artwork).material},
                {"counters", std::move(counters)},
                {"actionLine", action && !lines.empty() ? lines.front() : Json(nullptr)},
                {"canMake", live && !job && can_make},
                {"lines", action && !displayed ? Json::array() : std::move(lines)}};
    if (job)
        result["activeJob"] = {{"jobId", job->id},
                               {"remainingMs", job->remaining_ms},
                               {"durationMs", job->duration_ms}};
    return result;
}

Json GameView::production_status(const WorldRead &read, Identity owner_id) {
    const auto owner = read.find_item(owner_id);
    if (!owner)
        throw Failure(FailureTag::item, {{"itemId", owner_id}}, "Production owner is missing.");
    const auto &item = catalog_.item_at(read.item_definition_slot(*owner));
    Json jobs = Json::array(), lines = Json::array();
    const auto active = read.item_job(*owner);
    if (active) {
        const auto job = read.job(*active);
        const auto slot = catalog_.recipe_slot(item.slot, job.recipe);
        if (slot == missing_catalog_slot)
            throw Failure(FailureTag::recipe, {{"itemId", owner_id}, {"productionUid", job.recipe}},
                          "Paid Job recipe is missing.");
        const auto run = gate(read, *owner, catalog_.recipe_at(slot).run_while, true);
        Json rejected = Json::array();
        blockers(rejected, run);
        jobs.push_back({{"jobId", job.id},
                        {"productionUid", job.recipe},
                        {"durationMs", job.duration_ms},
                        {"remainingMs", job.remaining_ms},
                        {"status", work_status(job.remaining_ms, run.active)},
                        {"canContinue", run.active},
                        {"blockers", std::move(rejected)}});
    }
    for (const auto slot : item.recipes) {
        const auto &line = catalog_.recipe_at(slot);
        const auto available = gate(read, *owner, line.available, true);
        const auto run = gate(read, *owner, line.run_while, true);
        const auto input = materials_.inspect(read, *owner, line);
        const auto shown = gate(read, *owner, line.visible, false);
        Json rule_blockers = Json::array();
        blockers(rule_blockers, available);
        blockers(rule_blockers, run);
        auto start_blockers = rule_blockers;
        Json inputs = Json::array();
        bool ready = true;
        for (std::size_t index = 0; index < input.size(); ++index) {
            const auto &entry = input[index];
            inputs.push_back({{"inputIndex", index},
                              {"ready", entry.ready},
                              {"availableQuantity", entry.available},
                              {"missingQuantity", entry.missing}});
            ready = ready && entry.ready;
            if (!entry.ready)
                start_blockers.push_back({{"type", "missing-material"},
                                          {"inputIndex", index},
                                          {"missingQuantity", entry.missing}});
        }
        if (active)
            start_blockers.push_back({{"type", "owner-busy"}});
        const bool enabled = !read.hold(*owner) && available.active && run.active;
        lines.push_back({{"productionUid", line.uid},
                         {"shown", shown.active},
                         {"enabled", enabled},
                         {"runtimeMs", line.duration_ms},
                         {"inputsReady", ready},
                         {"inputs", std::move(inputs)},
                         {"ruleBlockers", std::move(rule_blockers)},
                         {"start",
                          {{"allowed", enabled && ready && !active},
                           {"blockers", std::move(start_blockers)}}}});
    }
    return {{"ownerItemId", owner_id},
            {"itemUid", item.uid},
            {"location", location(read.location(*owner))},
            {"jobs", std::move(jobs)},
            {"lines", std::move(lines)}};
}

Json GameView::interaction(const WorldRead &read, const Interaction &value, bool simple) {
    if (value.invalidated != Invalidation::none)
        return {{"interactionId", value.id},
                {"state", "invalidated"},
                {"reason",
                 value.invalidated == Invalidation::moved ? "source-moved" : "source-unavailable"}};
    const auto source = read.find_item(value.source.id);
    if (!source || read.item_definition(*source) != value.source.definition)
        return nullptr;
    Json preview = nullptr;
    if (value.target) {
        const auto kind = movement_.preview(read, SemanticDropCommand{value.hold, value.source,
                                                                      value.target->location,
                                                                      value.target->occupant});
        std::string_view name;
        switch (kind) {
        case Movement::DropKind::move:
            name = "move";
            break;
        case Movement::DropKind::swap:
            name = "swap";
            break;
        case Movement::DropKind::interaction:
            name = "interaction";
            break;
        case Movement::DropKind::ignored:
            name = "ignored";
            break;
        case Movement::DropKind::reject:
            name = "reject";
            break;
        }
        preview = {{"kind", name}};
    }
    Json candidates = Json::array();
    if (simple) {
        const auto &definition = catalog_.item_at(read.item_definition_slot(*source));
        if (const auto room = read.find_room(value.source.location.space))
            for (auto item = read.first_item(*room); item.slot != no_slot;
                 item = read.next_local_item(item))
                if (item != *source && !read.hold(item) &&
                    contacts(definition, catalog_.item_at(read.item_definition_slot(item))))
                    candidates.push_back(read.item_id(item));
    }
    return {{"interactionId", value.id},
            {"state", "active"},
            {"sourceItemId", value.source.id},
            {"targetRevision", value.target_revision},
            {"preview", std::move(preview)},
            {"assistance", {{"enabled", simple}, {"candidateItemIds", std::move(candidates)}}}};
}

Json GameView::instances(const WorldRead &read, const Json &filters) const {
    std::unordered_set<Identity> requested;
    std::unordered_set<DefinitionId> definitions;
    if (filters.contains("itemIds"))
        for (const auto &id : filters.at("itemIds"))
            requested.insert(id.get<Identity>());
    if (filters.contains("itemUids"))
        for (const auto &id : filters.at("itemUids"))
            definitions.insert(id.get<DefinitionId>());
    Json instances = Json::array(), missing = Json::array();
    for (auto item = read.first_item(); item.slot != no_slot; item = read.next_item(item)) {
        const auto id = read.item_id(item);
        const auto definition = read.item_definition(item);
        if ((filters.contains("itemIds") && !requested.contains(id)) ||
            (filters.contains("itemUid") && filters.at("itemUid") != definition) ||
            (filters.contains("itemUids") && !definitions.contains(definition)) ||
            (filters.contains("space") && filters.at("space") != read.location(item).space))
            continue;
        Json schedule = nullptr;
        if (read.has_schedule(item)) {
            schedule = Json::object();
            const auto slot = read.item_definition_slot(item);
            const auto &timers = catalog_.item_at(slot).interval_receipts;
            for (CatalogSlot ordinal = 0; ordinal < timers.size(); ++ordinal) {
                const auto &timer = catalog_.interval_at_receipt(slot, ordinal);
                schedule[std::to_string(admitted(timer.uid))] = {
                    {"remainingMs", read.timer_remaining(item, ordinal)}};
            }
        }
        instances.push_back({{"itemId", id},
                             {"revision", read.revision(item)},
                             {"itemUid", definition},
                             {"location", location(read.location(item))},
                             {"schedule", std::move(schedule)}});
    }
    if (filters.contains("itemIds")) {
        std::unordered_set<Identity> reported;
        for (const auto &value : filters.at("itemIds")) {
            const auto id = value.get<Identity>();
            if (!read.find_item(id) && reported.insert(id).second)
                missing.push_back(id);
        }
    }
    return {{"instances", std::move(instances)}, {"missingItemIds", std::move(missing)}};
}
Json GameView::inspect(const WorldRead &read, std::optional<Identity> selected_item) const {
    if (!selected_item)
        throw std::logic_error("World diagnostics use the direct state writer.");
    const auto selected_handle = read.find_item(*selected_item);
    if (!selected_handle)
        return {{"kind", "not-found"}};
    std::unordered_set<Identity> roots{*selected_item};
    bool added = true;
    while (added) {
        added = false;
        for (auto room = read.first_room(); room != no_slot; room = read.next_room(room))
            if (roots.contains(read.room_owner(room)))
                for (auto item = read.first_item(room); item.slot != no_slot;
                     item = read.next_local_item(item))
                    added = roots.insert(read.item_id(item)).second || added;
    }
    Json items = Json::array(), jobs = Json::array(), rooms = Json::array();
    for (auto item = read.first_item(); item.slot != no_slot; item = read.next_item(item))
        if (read.item_id(item) != *selected_item && roots.contains(read.item_id(item)))
            items.push_back(item_value(read.capture(item)));
    for (auto job = read.first_job(); job.slot != no_slot; job = read.next_job(job)) {
        const auto value = read.job(job);
        if (roots.contains(value.owner))
            jobs.push_back(job_value(value));
    }
    for (auto room = read.first_room(); room != no_slot; room = read.next_room(room))
        if (roots.contains(read.room_owner(room)))
            rooms.push_back(
                {{"ownerItemId", read.room_owner(room)},
                 {"spaceUid", read.room_creating_definition(room)},
                 {"space", read.room_id(room)},
                 {"activeSpaceUid", catalog_.space_at(read.room_active_definition(room)).uid}});
    return {{"kind", "item"},
            {"value",
             {{"selectedItem", item_value(read.capture(*selected_handle))},
              {"inventoryRootItems", std::move(items)},
              {"jobs", std::move(jobs)},
              {"ownedInventorySpaces", std::move(rooms)}}}};
}
Json GameView::board_text(const WorldRead &read, Identity space) const {
    const auto room = read.find_room(space);
    if (!room)
        return {{"kind", "not-found"}, {"space", space}};
    const auto &definition = catalog_.space_at(read.room_active_definition(*room));
    Json items = Json::array(), mask = Json::array();
    for (const auto point : definition.mask)
        mask.push_back({{"x", point.x}, {"y", point.y}});
    for (auto item = read.first_item(*room); item.slot != no_slot;
         item = read.next_local_item(item)) {
        const auto point = read.location(item);
        items.push_back({{"itemId", read.item_id(item)},
                         {"itemUid", read.item_definition(item)},
                         {"position", {{"x", point.x}, {"y", point.y}}}});
    }
    return {{"kind", "ready"},
            {"space", space},
            {"spaceUid", definition.uid},
            {"current", space == read.current_space()},
            {"width", definition.width},
            {"height", definition.height},
            {"mask", std::move(mask)},
            {"items", std::move(items)}};
}
} // namespace serakki
