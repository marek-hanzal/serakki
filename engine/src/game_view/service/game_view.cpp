#include "game_view/service/game_view.hpp"
#include "game_error/error/failure.hpp"
#include "wire/service/binary_reply.hpp"
#include <algorithm>
#include <cmath>
#include <unordered_set>
#include <utility>

namespace serakki {
    namespace {
        template <typename T> const T &admitted(const Prepared<T> &value) {
            if (!value)
                throw Failure(FailureCode::runtime, value.error().message);
            return *value;
        }

        void position(BinaryReplyWriter &output, GridPoint point) {
            output.object(2);
            output.field("x", point.x);
            output.field("y", point.y);
        }

        std::string_view work_status(std::uint64_t remaining, bool runnable) {
            return !runnable ? "paused" : remaining ? "running" : "awaiting-outcome";
        }

        void witness(BinaryReplyWriter &output, const ConditionResult &gate, bool blocker = false) {
            if (!gate.condition_uid || gate.witness.rule_index == missing_catalog_slot)
                throw std::logic_error("A failed Condition lost its exact primitive witness.");
            output.object(3U + (gate.witness.group_uid ? 1U : 0U) + (blocker ? 1U : 0U));
            output.field("conditionUid", gate.condition_uid);
            output.field("ruleIndex", gate.witness.rule_index);
            output.field("hasHint", gate.has_hint);
            if (gate.witness.group_uid)
                output.field("ruleSetUid", gate.witness.group_uid);
            if (blocker)
                output.field("type", "availability-unmet");
        }

        bool selected(const CatalogItem &item, const Selector &selector) {
            switch (selector.kind) {
            case SelectorKind::any:
                return true;
            case SelectorKind::item:
                return item.uid == selector.definition.uid;
            case SelectorKind::group:
                return std::ranges::any_of(item.groups, [&](const auto &group) {
                    return group.uid == selector.definition.uid;
                });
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

    ConditionResult GameView::gate(
        const WorldRead &read,
        ItemHandle owner,
        CatalogReference condition,
        bool explain
    ) {
        if (!condition.uid)
            return {true, 0, {}, false};
        const auto definition = read.item_definition_slot(owner);
        return conditions_.evaluate(
            condition,
            {read,
             SelfReceipt{read, owner},
             read.item_id(owner),
             read.location(owner),
             read,
             {read.item_definition(owner), definition}},
            explain
        );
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
        const bool material_ready = materials_.ready(read, owner, line);
        const auto visible = gate(read, owner, line.visible, false);
        return visible.active && available.active && run.active && !read.hold(owner) &&
               !read.item_job(owner) && material_ready;
    }

    bool GameView::control_enabled(
        const WorldRead &read,
        ItemHandle owner,
        CatalogSlot recipe,
        std::optional<Identity> job
    ) {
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
        if (job &&
            (!active || read.job(*active).id != *job || read.job(*active).recipe != line.uid))
            return false;
        if (read.hold(owner))
            return false;
        const bool paid = active && read.job(*active).recipe == line.uid;
        return (paid || gate(read, owner, line.available, false).active) &&
               gate(read, owner, line.run_while, false).active;
    }

    GameView::Board GameView::board(const WorldRead &read, Identity space) {
        const auto room = read.find_room(space);
        if (!room)
            throw Failure(
                FailureTag::space,
                {{FailureField::space, space}},
                "Board Space is missing."
            );
        const auto &definition = catalog_.space_at(read.room_active_definition(*room));
        Board result{space, definition.uid, definition.atmosphere.uid, {}, {}};
        for (auto item = read.first_item(*room); item.slot != no_slot;
             item = read.next_local_item(item)) {
            const auto point = read.location(item);
            BoardActor actor{read.item_id(item),
                             read.item_definition(item),
                             0,
                             {point.x, point.y},
                             {},
                             false,
                             false};
            if (const auto handle = read.item_job(item)) {
                const auto job = read.job(*handle);
                const auto recipe =
                    catalog_.recipe_slot(read.item_definition_slot(item), job.recipe);
                if (recipe == missing_catalog_slot)
                    throw Failure(
                        FailureTag::recipe,
                        {{FailureField::item_id, actor.id},
                         {FailureField::production_uid, job.recipe}},
                        "Live Job recipe is missing."
                    );
                actor.running =
                    gate(read, item, catalog_.recipe_at(recipe).run_while, false).active &&
                    job.duration_ms > 0;
                if (job.duration_ms > 0)
                    actor.progress = std::clamp(
                        1.0 - static_cast<double>(job.remaining_ms) /
                                  static_cast<double>(job.duration_ms),
                        0.0,
                        1.0
                    );
            }
            actor.material = material(read, item);
            actor.shortcut = shortcut(read, item);
            result.actors.push_back(actor);
        }
        if (const auto override = read.atmosphere(*room)) {
            result.atmosphere = override->target;
            if (override->transition)
                result.transition = Board::Transition{override->transition->elapsed /
                                                          override->transition->duration,
                                                      override->transition->from};
        }
        return result;
    }

    void GameView::append_board(
        BinaryReplyWriter &output,
        const Board &board,
        std::uint64_t epoch,
        const std::optional<BoardNotice> &notice
    ) {
        output.object(6);
        output.field("boardEpoch", epoch);
        output.field("space", board.space);
        output.field("spaceUid", board.definition);
        output.text("navigationNotice");
        if (notice) {
            output.object(notice->destroyed ? 5U : 3U);
            output.field("sequence", notice->sequence);
            output.field("reason", notice->destroyed ? "destroyed" : "rebuilt");
            if (notice->destroyed)
                output.field("destroyedSpaceUid", notice->destroyed);
            output.field("destinationSpaceUid", notice->destination);
            if (notice->destroyed)
                output.field("home", notice->home);
        } else
            output.null_value();
        output.text("actors");
        output.array(board.actors.size());
        for (const auto &actor : board.actors) {
            output.array(actor.progress ? 8U : 7U);
            output.integer_value(actor.id);
            output.integer_value(actor.definition);
            output.integer_value(actor.position.x);
            output.integer_value(actor.position.y);
            output.integer_value(actor.material);
            output.boolean_value(actor.running);
            output.boolean_value(actor.shortcut);
            if (actor.progress)
                output.number_value(*actor.progress);
        }
        output.text("environment");
        output.object(board.transition ? 2U : 1U);
        if (board.atmosphere)
            output.field("atmosphereUid", board.atmosphere);
        else
            output.field("atmosphereUid", nullptr);
        if (board.transition) {
            output.text("transition");
            output.object(2);
            output.field("progress", board.transition->progress);
            output.field("fromAtmosphereUid", board.transition->from);
        }
    }

    GameView::LineState GameView::detail_line(
        const WorldRead &read,
        const CatalogItem &item,
        const CatalogRecipe &line,
        std::optional<ItemHandle> owner,
        std::optional<PaidJob> active
    ) {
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
        const bool play_ready = owner && !read.hold(*owner) && visibility.active &&
                                available.active && run.active && material_ready && !active;
        const bool can_cancel = controllable && admitted(item.ui) == ItemUi::production && paid;
        const auto &blocking = !paid && !available.active ? available : run;
        return {line.uid,
                line.duration_ms,
                line.materials.size(),
                visibility.active,
                enabled,
                controllable,
                paid,
                material_ready,
                play_ready,
                can_cancel,
                visibility.active && paid ? active : std::nullopt,
                std::move(readiness),
                visibility.active && !blocking.active && blocking.has_hint ? std::optional{blocking}
                                                                           : std::nullopt};
    }

    void GameView::append_line(BinaryReplyWriter &output, const LineState &line) {
        output.object(line.blocking_hint ? 9U : 8U);
        output.field("productionUid", line.recipe);
        output.field("enabled", line.controllable);
        output.field("runtimeMs", line.runtime_ms);
        output.field("materialVisualAvailable", line.material_ready);
        output.field("playReady", line.play_ready);
        output.text("controls");
        output.object(1);
        output.field("canCancel", line.can_cancel);
        output.text("work");
        output.object(line.work ? 4U : 1U);
        if (line.work) {
            output.field("status", work_status(line.work->remaining_ms, line.enabled));
            output.field("jobId", line.work->id);
            output.field("remainingMs", line.work->remaining_ms);
            output.field("durationMs", line.work->duration_ms);
        } else
            output.field("status", "idle");
        output.text("inputs");
        output.array(line.input_count);
        for (std::size_t index = 0; index < line.input_count; ++index) {
            output.object(line.paid ? 3U : line.readiness ? 4U : 2U);
            output.field("inputIndex", index);
            output.field("paid", line.paid);
            if (line.paid)
                output.field("ready", true);
            else if (line.readiness) {
                output.field("availableQuantity", (*line.readiness)[index].available);
                output.field("ready", (*line.readiness)[index].ready);
            }
        }
        if (line.blocking_hint) {
            output.text("blockingHint");
            witness(output, *line.blocking_hint);
        }
    }

    void GameView::append_detail(
        BinaryReplyWriter &output,
        const WorldRead &read,
        std::uint64_t watch,
        const DetailSubject &subject
    ) {
        const auto live =
            subject.removed ? std::optional<ItemHandle>{} : read.find_item(subject.item);
        if (!live && !subject.removed) {
            output.object(7);
            output.field("watchId", watch);
            output.text("target");
            output.object(1);
            output.field("kind", "unavailable");
            output.field("materialUid", nullptr);
            output.text("counters");
            output.array(0);
            output.field("actionLine", nullptr);
            output.field("canMake", false);
            output.text("lines");
            output.array(0);
            return;
        }
        const auto *retained = subject.removed ? &*subject.removed : nullptr;
        const auto identity = live ? read.item_id(*live) : retained->id;
        const auto definition = live ? read.item_definition(*live) : retained->definition;
        const auto *item = catalog_.item(definition);
        if (!item)
            throw Failure(
                FailureTag::item,
                {{FailureField::item_uid, definition}},
                "Detail Item is missing."
            );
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
            std::erase_if(states, [](const auto &state) {
                return !state.visible;
            });
            std::ranges::stable_sort(states, [](const auto &left, const auto &right) {
                return left.enabled && !right.enabled;
            });
        }
        const auto can_make = std::ranges::any_of(states, [](const LineState &line) {
            return line.visible && line.play_ready;
        });
        output.object(job ? 8U : 7U);
        output.field("watchId", watch);
        output.text("target");
        output.object(4);
        output.field("kind", live ? "live" : "removed");
        output.field("itemId", identity);
        output.field("itemUid", definition);
        if (live) {
            output.text("location");
            output.value_location(read.location(*live));
        } else
            output.field("removedAtSequence", subject.removed_at);
        output.field(
            "materialUid",
            live ? material(read, *live) : admitted(item->artwork).material
        );

        output.text("counters");
        const auto count_offset = output.open_array();
        std::size_t counters = 0;
        const auto append_counter = [&](const NamedCounter &entry) {
            const bool minimum = entry.state.bounds.present & CounterBounds::has_minimum;
            const bool maximum = entry.state.bounds.present & CounterBounds::has_maximum;
            output.object(2U + (minimum ? 1U : 0U) + (maximum ? 1U : 0U));
            output.field("uid", entry.uid);
            output.field("value", entry.state.value.number());
            if (minimum)
                output.field("min", entry.state.bounds.minimum / 100.0);
            if (maximum)
                output.field("max", entry.state.bounds.maximum / 100.0);
            ++counters;
        };
        if (live)
            for (auto member = read.first_counter(*live); member != no_slot;
                 member = read.next_counter(member))
                append_counter(read.counter_member(*live, member));
        else if (retained->counters)
            for (const auto &entry : *retained->counters)
                append_counter(entry);
        output.close_array(count_offset, counters);

        output.text("actionLine");
        if (action && !states.empty())
            append_line(output, states.front());
        else
            output.null_value();
        output.field("canMake", live && !job && can_make);
        output.text("lines");
        if (action && !displayed)
            output.array(0);
        else {
            output.array(states.size());
            for (const auto &state : states)
                append_line(output, state);
        }
        if (job) {
            output.text("activeJob");
            output.object(3);
            output.field("jobId", job->id);
            output.field("remainingMs", job->remaining_ms);
            output.field("durationMs", job->duration_ms);
        }
    }

    void GameView::append_production_status(
        BinaryReplyWriter &output,
        const WorldRead &read,
        Identity owner_id
    ) {
        const auto owner = read.find_item(owner_id);
        if (!owner)
            throw Failure(
                FailureTag::item,
                {{FailureField::item_id, owner_id}},
                "Production owner is missing."
            );
        const auto &item = catalog_.item_at(read.item_definition_slot(*owner));
        const auto active = read.item_job(*owner);
        output.object(5);
        output.field("ownerItemId", owner_id);
        output.field("itemUid", item.uid);
        output.text("location");
        output.value_location(read.location(*owner));
        output.text("jobs");
        output.array(active ? 1U : 0U);
        if (active) {
            const auto job = read.job(*active);
            const auto slot = catalog_.recipe_slot(item.slot, job.recipe);
            if (slot == missing_catalog_slot)
                throw Failure(
                    FailureTag::recipe,
                    {{FailureField::item_id, owner_id}, {FailureField::production_uid, job.recipe}},
                    "Paid Job recipe is missing."
                );
            const auto run = gate(read, *owner, catalog_.recipe_at(slot).run_while, true);
            output.object(7);
            output.field("jobId", job.id);
            output.field("productionUid", job.recipe);
            output.field("durationMs", job.duration_ms);
            output.field("remainingMs", job.remaining_ms);
            output.field("status", work_status(job.remaining_ms, run.active));
            output.field("canContinue", run.active);
            output.text("blockers");
            output.array(run.active ? 0U : 1U);
            if (!run.active)
                witness(output, run, true);
        }
        output.text("lines");
        output.array(item.recipes.size());
        for (const auto slot : item.recipes) {
            const auto &line = catalog_.recipe_at(slot);
            const auto available = gate(read, *owner, line.available, true);
            const auto run = gate(read, *owner, line.run_while, true);
            const auto input = materials_.inspect(read, *owner, line);
            const auto shown = gate(read, *owner, line.visible, false);
            const auto missing = static_cast<std::size_t>(
                std::ranges::count(input, false, &MaterialAllocator::Availability::ready)
            );
            const auto rules = (available.active ? 0U : 1U) + (run.active ? 0U : 1U);
            const auto append_rules = [&] {
                if (!available.active)
                    witness(output, available, true);
                if (!run.active)
                    witness(output, run, true);
            };
            const bool enabled = !read.hold(*owner) && available.active && run.active;
            output.object(8);
            output.field("productionUid", line.uid);
            output.field("shown", shown.active);
            output.field("enabled", enabled);
            output.field("runtimeMs", line.duration_ms);
            output.field("inputsReady", missing == 0);
            output.text("inputs");
            output.array(input.size());
            for (std::size_t index = 0; index < input.size(); ++index) {
                const auto &entry = input[index];
                output.object(4);
                output.field("inputIndex", index);
                output.field("ready", entry.ready);
                output.field("availableQuantity", entry.available);
                output.field("missingQuantity", entry.missing);
            }
            output.text("ruleBlockers");
            output.array(rules);
            append_rules();
            output.text("start");
            output.object(2);
            output.field("allowed", enabled && missing == 0 && !active);
            output.text("blockers");
            output.array(rules + missing + (active ? 1U : 0U));
            append_rules();
            for (std::size_t index = 0; index < input.size(); ++index)
                if (!input[index].ready) {
                    output.object(3);
                    output.field("type", "missing-material");
                    output.field("inputIndex", index);
                    output.field("missingQuantity", input[index].missing);
                }
            if (active) {
                output.object(1);
                output.field("type", "owner-busy");
            }
        }
    }

    void GameView::append_interaction(
        BinaryReplyWriter &output,
        const WorldRead &read,
        const Interaction &value,
        bool simple
    ) {
        if (value.invalidated != Invalidation::none) {
            output.object(3);
            output.field("interactionId", value.id);
            output.field("state", "invalidated");
            output.field(
                "reason",
                value.invalidated == Invalidation::moved ? "source-moved" : "source-unavailable"
            );
            return;
        }
        const auto source = read.find_item(value.source.id);
        if (!source || read.item_definition(*source) != value.source.definition) {
            output.null_value();
            return;
        }
        output.object(6);
        output.field("interactionId", value.id);
        output.field("state", "active");
        output.field("sourceItemId", value.source.id);
        output.field("targetRevision", value.target_revision);
        output.text("preview");
        if (value.target) {
            const auto kind = movement_.preview(
                read,
                SemanticDropCommand{value.hold,
                                    value.source,
                                    value.target->location,
                                    value.target->occupant}
            );
            const auto name = [&] {
                switch (kind) {
                case Movement::DropKind::move:
                    return "move";
                case Movement::DropKind::swap:
                    return "swap";
                case Movement::DropKind::interaction:
                    return "interaction";
                case Movement::DropKind::ignored:
                    return "ignored";
                case Movement::DropKind::reject:
                    return "reject";
                }
                std::unreachable();
            }();
            output.object(1);
            output.field("kind", name);
        } else
            output.null_value();
        output.text("assistance");
        output.object(2);
        output.field("enabled", simple);
        output.text("candidateItemIds");
        const auto offset = output.open_array();
        std::size_t candidates = 0;
        if (simple) {
            const auto &definition = catalog_.item_at(read.item_definition_slot(*source));
            if (const auto room = read.find_room(value.source.location.space))
                for (auto item = read.first_item(*room); item.slot != no_slot;
                     item = read.next_local_item(item))
                    if (item != *source && !read.hold(item) &&
                        contacts(definition, catalog_.item_at(read.item_definition_slot(item)))) {
                        output.integer_value(read.item_id(item));
                        ++candidates;
                    }
        }
        output.close_array(offset, candidates);
    }

    void GameView::append_instances(
        BinaryReplyWriter &output,
        const WorldRead &read,
        const InstanceFilter &filters
    ) const {
        const std::unordered_set<DefinitionId> definitions(filters.definitions.begin(), filters.definitions.end());
        output.object(2);
        output.text("instances");
        const auto offset = output.open_array();
        std::size_t instances = 0;
        const auto append_matching = [&](ItemHandle item) {
            const auto definition = read.item_definition(item);
            if ((filters.definition && *filters.definition != definition) ||
                (!definitions.empty() && !definitions.contains(definition))) {
                return;
            }
            output.object(5);
            output.field("itemId", read.item_id(item));
            output.field("revision", read.revision(item));
            output.field("itemUid", definition);
            output.text("location");
            output.value_location(read.location(item));
            output.text("schedule");
            if (read.has_schedule(item)) {
                const auto slot = read.item_definition_slot(item);
                const auto &timers = catalog_.item_at(slot).interval_receipts;
                output.object(timers.size());
                for (CatalogSlot ordinal = 0; ordinal < timers.size(); ++ordinal) {
                    const auto &timer = catalog_.interval_at_receipt(slot, ordinal);
                    output.numeric_key(admitted(timer.uid));
                    output.object(1);
                    output.field("remainingMs", read.timer_remaining(item, ordinal));
                }
            } else {
                output.null_value();
            }
            ++instances;
        };

        std::vector<Identity> missing;
        if (!filters.items.empty()) {
            struct OrderedItem {
                std::uint64_t order;
                ItemHandle handle;
            };

            std::vector<OrderedItem> found;
            found.reserve(filters.items.size());
            std::unordered_set<Identity> seen;
            for (const auto id : filters.items) {
                if (!seen.insert(id).second) {
                    continue;
                }
                const auto item = read.find_item(id);
                if (!item) {
                    missing.push_back(id);
                } else if (!filters.space || read.location(*item).space == *filters.space) {
                    found.push_back({read.item_order_key(*item), *item});
                }
            }
            // Rows follow World order. Missing IDs retain their first request position.
            std::ranges::sort(found, {}, &OrderedItem::order);
            for (const auto &entry : found) {
                append_matching(entry.handle);
            }
        } else if (filters.space) {
            if (const auto room = read.find_room(*filters.space)) {
                for (auto item = read.first_item(*room); item.slot != no_slot; item = read.next_local_item(item)) {
                    append_matching(item);
                }
            }
        } else {
            for (auto item = read.first_item(); item.slot != no_slot; item = read.next_item(item)) {
                append_matching(item);
            }
        }
        output.close_array(offset, instances);
        output.text("missingItemIds");
        output.array(missing.size());
        for (const auto id : missing) {
            output.integer_value(id);
        }
    }

    void GameView::append_inspection(
        BinaryReplyWriter &output,
        const WorldRead &read,
        Identity selected_item
    ) const {
        const auto selected_handle = read.find_item(selected_item);
        if (!selected_handle) {
            output.object(1);
            output.field("kind", "not-found");
            return;
        }
        std::unordered_set<Identity> roots{selected_item};
        bool added = true;
        while (added) {
            added = false;
            for (auto room = read.first_room(); room != no_slot; room = read.next_room(room))
                if (roots.contains(read.room_owner(room)))
                    for (auto item = read.first_item(room); item.slot != no_slot;
                         item = read.next_local_item(item))
                        added = roots.insert(read.item_id(item)).second || added;
        }
        output.object(2);
        output.field("kind", "item");
        output.text("value");
        output.object(4);
        output.text("selectedItem");
        output.value_item(read, *selected_handle);
        output.text("inventoryRootItems");
        output.array(roots.size() - 1);
        for (auto item = read.first_item(); item.slot != no_slot; item = read.next_item(item))
            if (read.item_id(item) != selected_item && roots.contains(read.item_id(item)))
                output.value_item(read, item);
        output.text("jobs");
        const auto jobs_offset = output.open_array();
        std::size_t jobs = 0;
        for (auto job = read.first_job(); job.slot != no_slot; job = read.next_job(job)) {
            const auto value = read.job(job);
            if (roots.contains(value.owner)) {
                output.value_job(value);
                ++jobs;
            }
        }
        output.close_array(jobs_offset, jobs);
        output.text("ownedInventorySpaces");
        const auto rooms_offset = output.open_array();
        std::size_t rooms = 0;
        for (auto room = read.first_room(); room != no_slot; room = read.next_room(room))
            if (roots.contains(read.room_owner(room))) {
                output.object(4);
                output.field("ownerItemId", read.room_owner(room));
                output.field("spaceUid", read.room_creating_definition(room));
                output.field("space", read.room_id(room));
                output.field(
                    "activeSpaceUid",
                    catalog_.space_at(read.room_active_definition(room)).uid
                );
                ++rooms;
            }
        output.close_array(rooms_offset, rooms);
    }

    void GameView::append_board_text(
        BinaryReplyWriter &output,
        const WorldRead &read,
        Identity space
    ) const {
        const auto room = read.find_room(space);
        if (!room) {
            output.object(2);
            output.field("kind", "not-found");
            output.field("space", space);
            return;
        }
        const auto &definition = catalog_.space_at(read.room_active_definition(*room));
        output.object(8);
        output.field("kind", "ready");
        output.field("space", space);
        output.field("spaceUid", definition.uid);
        output.field("current", space == read.current_space());
        output.field("width", definition.width);
        output.field("height", definition.height);
        output.text("mask");
        output.array(definition.mask.size());
        for (const auto point : definition.mask)
            position(output, point);
        output.text("items");
        const auto offset = output.open_array();
        std::size_t items = 0;
        for (auto item = read.first_item(*room); item.slot != no_slot;
             item = read.next_local_item(item)) {
            const auto point = read.location(item);
            output.object(3);
            output.field("itemId", read.item_id(item));
            output.field("itemUid", read.item_definition(item));
            output.text("position");
            position(output, {point.x, point.y});
            ++items;
        }
        output.close_array(offset, items);
    }
} // namespace serakki
