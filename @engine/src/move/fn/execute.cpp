#include "move/fn/execute.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/apply.hpp"
#include "contact/fn/select.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/rule.hpp"
#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/fn/move.hpp"
#include "item/schema/items.hpp"
#include "move/schema/selection.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/refusal.hpp"
#include "outcome/schema/scratch.hpp"
#include "record/fn/append.hpp"
#include "record/fn/fill.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/reserve.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "record/schema/records.hpp"
#include "routing/fn/next.hpp"
#include "routing/schema/step.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"
#include "undo/schema/mark.hpp"

#include <cstdint>
#include <expected>
#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace serakki::move {

    using serakki::outcome::MoveRefusal;
    using serakki::outcome::Refusal;
    using serakki::outcome::Status;
    using serakki::slot::kNoSlot;
    using BoardLocation = serakki::board::location::Location;
    using serakki::identity::Identity;
    using serakki::item::record::InteractionRecord;
    using serakki::item::record::MoveRecord;
    using serakki::item::record::PlaceRecord;
    using serakki::record::Records;
    using serakki::session::Session;
    using serakki::slot::Slot;
    using serakki::uid::Uid;
    using serakki::undo::Mark;

    Status execute(
        Session &session,
        Records &records,
        const Selection &selection,
        Mark population_mark,
        serakki::random::State &random,
        std::uint16_t &remaining_moves,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const Slot source = serakki::item::find(items, selection.owner_id);
        if (source == kNoSlot || items.definitions[source] != selection.owner_def.index) {
            return {};
        }
        if (items.holds[source] != 0) {
            return std::unexpected(serakki::outcome::held(selection.owner_id));
        }
        if (remaining_moves == 0) {
            return {};
        }
        --remaining_moves;

        const BoardLocation previous = items.locations[source];
        const auto step = serakki::routing::next(session, source, selection.target, random, scratch.routing);
        if (!step) {
            return std::unexpected(Refusal{MoveRefusal{MoveRefusal::Reason::no_route}, "no-route"});
        }

        const BoardLocation destination{step->cell, previous.space};
        if (step->contact_slot == kNoSlot) {
            const Slot space = items.space_slots[source];
            serakki::item::move(session, source, space, destination.x, destination.y, true);
            serakki::record::append(
                records,
                MoveRecord{selection.owner_id, selection.owner_def.uid, previous, destination}
            );
            serakki::record::append(
                records,
                PlaceRecord{
                    selection.owner_id,
                    selection.owner_def.uid,
                    previous,
                    destination,
                    selection.owner_id,
                }
            );
            return {};
        }

        const Slot target = step->contact_slot;
        const Identity target_id = items.ids[target];
        const Uid target_uid = serakki::item::definition_uid(session.items, session.config->items, target);
        const BoardLocation target_location = items.locations[target];
        const auto *contact =
            serakki::contact::select(*session.config, items.definitions[source], items.definitions[target]);
        if (!contact) {
            return std::unexpected(Refusal{MoveRefusal{MoveRefusal::Reason::no_interaction}, "no-interaction"});
        }

        const auto record_mark = serakki::record::mark(records);
        const std::uint32_t move_record = serakki::record::reserve(records);
        const std::uint32_t contact_record = serakki::record::reserve(records);
        auto status = serakki::contact::apply(
            session,
            records,
            population_mark,
            source,
            target,
            *contact,
            random,
            scratch,
            inputs
        );
        if (!status) {
            serakki::record::truncate(records, record_mark);
            return status;
        }
        serakki::record::fill(
            records,
            move_record,
            MoveRecord{selection.owner_id, selection.owner_def.uid, previous, destination}
        );
        serakki::record::fill(
            records,
            contact_record,
            InteractionRecord{
                previous.space,
                selection.owner_id,
                selection.owner_def.uid,
                target_id,
                target_uid,
                contact->uid,
                contact->on == serakki::contact::Direction::receive,
                true,
                target_location,
            }
        );
        return {};
    }

} // namespace serakki::move
