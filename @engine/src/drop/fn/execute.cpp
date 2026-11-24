#include "drop/fn/execute.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/apply.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/rule.hpp"
#include "drop/fn/classify.hpp"
#include "drop/schema/command.hpp"
#include "drop/schema/current_actor.hpp"
#include "drop/schema/ignored.hpp"
#include "drop/schema/interacted.hpp"
#include "drop/schema/interacted_actor.hpp"
#include "drop/schema/kind.hpp"
#include "drop/schema/moved.hpp"
#include "drop/schema/plan.hpp"
#include "drop/schema/reason.hpp"
#include "drop/schema/rejected.hpp"
#include "drop/schema/result.hpp"
#include "drop/schema/swapped.hpp"
#include "error/fn/item_id.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-hold/fn/release.hpp"
#include "item-hold/schema/hold.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/fn/move.hpp"
#include "item/schema/items.hpp"
#include "record/fn/append.hpp"
#include "record/fn/fill.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/reserve.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space/fn/find.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::drop {

    using serakki::error::Failure;
    using serakki::error::WireErrorCode;
    using serakki::slot::kNoSlot;
    using BoardLocation = serakki::board::location::Location;
    using serakki::contact::Direction;
    using serakki::identity::Identity;
    using serakki::item::record::InteractionRecord;
    using serakki::item::record::PlaceRecord;
    using serakki::item::record::SwapRecord;
    using serakki::record::Records;
    using serakki::session::Session;
    using serakki::slot::Slot;
    using serakki::uid::Uid;

    namespace {

        /*
         * Resolves the original actor after contact so its reply can indicate
         * whether that identity survived and where it is now.
         */
        InteractedActor actor_result(
            Identity id,
            Identity previous_revision,
            BoardLocation previous_location,
            const Session &session
        ) {
            InteractedActor result{id, previous_revision, previous_location, {}};
            const auto &items = session.items;
            if (const Slot live = serakki::item::find(items, id); live != kNoSlot) {
                result.current = CurrentActor{id,
                                              serakki::item::definition_uid(session.items, session.config->items, live),
                                              items.revisions[live],
                                              items.locations[live]};
            }
            return result;
        }

        /*
         * Applies the decision for one command form. Both forms consume a matching
         * hold even when later admission rejects the Drop.
         */
        template <typename DropCommand>
        Result execute_command(
            Session &session,
            Records &records,
            const DropCommand &command,
            serakki::random::State &random,
            serakki::outcome::Scratch &scratch,
            serakki::production::input::Scratch &inputs
        ) {
            const auto &items = session.items;
            const Identity target_id = command.occupant ? command.occupant->id : 0;
            const serakki::item::hold::Hold hold{command.source.id, command.hold};
            if (hold.hold_id && !serakki::item::hold::release(session, hold)) {
                return Rejected{Reason::stale_source, command.source.id, target_id};
            }

            DropCommand unheld_command = command;
            unheld_command.hold = 0;
            const Plan plan = classify(session, unheld_command);

            const auto record_mark = serakki::record::mark(records);
            try {
                switch (plan.kind) {
                case Kind::ignored:
                    return Ignored{command.source.id, command.source.location};
                case Kind::reject:
                    return Rejected{plan.reason, command.source.id, target_id};
                case Kind::move: {
                    const Slot source = plan.source_slot;
                    const BoardLocation previous = items.locations[source];
                    const Uid source_uid = serakki::item::definition_uid(session.items, session.config->items, source);
                    const Slot destination = serakki::space::find(session.spaces, command.target.space);
                    serakki::item::move(session, source, destination, command.target.x, command.target.y, true);
                    serakki::record::append(
                        records,
                        PlaceRecord{command.source.id, source_uid, previous, command.target, command.source.id}
                    );
                    return Moved{{command.source.id, items.revisions[source], previous, command.target}};
                }
                case Kind::swap: {
                    const Slot source = plan.source_slot;
                    const Slot target = plan.target_slot;
                    const BoardLocation source_previous = items.locations[source];
                    const BoardLocation target_previous = items.locations[target];
                    const Uid source_uid = serakki::item::definition_uid(session.items, session.config->items, source);
                    const Uid target_uid = serakki::item::definition_uid(session.items, session.config->items, target);
                    const Identity target_identity = items.ids[target];
                    serakki::item::swap(session, source, target);
                    serakki::record::append(
                        records,
                        SwapRecord{
                            command.source.id,
                            source_uid,
                            target_identity,
                            target_uid,
                            source_previous,
                            target_previous,
                        }
                    );
                    return Swapped{
                        {command.source.id, items.revisions[source], source_previous, target_previous},
                        {target_identity, items.revisions[target], target_previous, source_previous},
                    };
                }
                case Kind::interaction: {
                    const Slot source = plan.source_slot;
                    const Slot target = plan.target_slot;
                    const Identity target_identity = items.ids[target];
                    const Identity source_revision = items.revisions[source];
                    const Identity target_revision = items.revisions[target];
                    const BoardLocation source_location = items.locations[source];
                    const BoardLocation target_location = items.locations[target];
                    const Uid source_uid = serakki::item::definition_uid(session.items, session.config->items, source);
                    const Uid target_uid = serakki::item::definition_uid(session.items, session.config->items, target);

                    const std::uint32_t contact_record = serakki::record::reserve(records);
                    const auto population_mark = serakki::undo::mark(session.journal);
                    const auto status = serakki::contact::apply(
                        session,
                        records,
                        population_mark,
                        source,
                        target,
                        *plan.contact,
                        random,
                        scratch,
                        inputs
                    );
                    if (!status) {
                        serakki::record::truncate(records, record_mark);
                        return Rejected{Reason::blocked, command.source.id, target_identity};
                    }

                    serakki::record::fill(
                        records,
                        contact_record,
                        InteractionRecord{
                            source_location.space,
                            command.source.id,
                            source_uid,
                            target_identity,
                            target_uid,
                            plan.contact->uid,
                            plan.contact->on == Direction::receive,
                            false,
                            {},
                        }
                    );
                    return Interacted{
                        plan.contact->uid,
                        plan.contact->on,
                        actor_result(command.source.id, source_revision, source_location, session),
                        {actor_result(target_identity, target_revision, target_location, session), target_uid},
                    };
                }
                }
            } catch (const Failure &error) {
                serakki::record::truncate(records, record_mark);
                if (error.code == WireErrorCode::interaction_same_item) {
                    return Rejected{Reason::blocked, command.source.id, target_id};
                }
                if (error.code == WireErrorCode::interaction_rule_not_found) {
                    return Rejected{Reason::invalid_target, command.source.id, target_id};
                }
                if (error.code == WireErrorCode::item_not_found) {
                    const Identity missing = serakki::error::item_id(error).value_or(0);
                    return Rejected{
                        missing == target_id ? Reason::stale_target : Reason::stale_source,
                        command.source.id,
                        target_id,
                    };
                }
                throw;
            }
            std::unreachable();
        }

    } // namespace

    Result execute(
        Session &session,
        Records &records,
        const Command &command,
        serakki::random::State &random,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    ) {
        return std::visit(
            [&](const auto &intent) {
                return execute_command(session, records, intent, random, scratch, inputs);
            },
            command
        );
    }

} // namespace serakki::drop
