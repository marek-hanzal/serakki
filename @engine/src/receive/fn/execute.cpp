#include "receive/fn/execute.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/apply.hpp"
#include "contact/fn/select.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/rule.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/fn/capture.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "outcome/fn/failure.hpp"
#include "outcome/fn/held.hpp"
#include "receive/schema/command.hpp"
#include "receive/schema/result.hpp"
#include "record/fn/fill.hpp"
#include "record/fn/reserve.hpp"
#include "record/fn/store_capture.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace serakki::receive {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::slot::kNoSlot;
    using BoardLocation = serakki::board::location::Location;
    using serakki::identity::Identity;
    using serakki::item::record::InteractionRecord;
    using serakki::slot::Slot;
    using serakki::uid::Uid;

    Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const Command &command,
        serakki::random::State &random,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    ) {
        if (command.source == command.target) {
            throw error::make(WireErrorCode::interaction_same_item, "Interaction requires distinct Items.");
        }

        const auto &items = session.items;
        auto require_participant = [&](Identity id) -> Slot {
            const Slot slot = serakki::item::find(items, id);
            if (slot == kNoSlot) {
                throw error::make(
                    WireErrorCode::item_not_found,
                    {{FailureField::item_id, id}},
                    "Interaction participant is missing."
                );
            }
            return slot;
        };
        const Slot source = require_participant(command.source);
        const Slot target = require_participant(command.target);
        if (items.revisions[source] != command.source_revision) {
            throw error::make(
                WireErrorCode::revision_conflict,
                {{FailureField::entity_id, command.source}},
                "Interaction participant revision is stale."
            );
        }
        if (items.revisions[target] != command.target_revision) {
            throw error::make(
                WireErrorCode::revision_conflict,
                {{FailureField::entity_id, command.target}},
                "Interaction participant revision is stale."
            );
        }
        if (items.holds[source] != 0) {
            throw serakki::outcome::failure(serakki::outcome::held(command.source));
        }
        if (items.holds[target] != 0) {
            throw serakki::outcome::failure(serakki::outcome::held(command.target));
        }

        const auto *rule =
            serakki::contact::select(*session.config, items.definitions[source], items.definitions[target]);
        if (!rule) {
            throw error::make(WireErrorCode::interaction_rule_not_found, "No interaction rule matches.");
        }

        Result result{};
        result.source_before = serakki::record::store_capture(
            records,
            serakki::item::state::capture(session.items, session.config->items, session.header, source, true)
        );
        result.target_before = serakki::record::store_capture(
            records,
            serakki::item::state::capture(session.items, session.config->items, session.header, target, true)
        );
        const BoardLocation source_location = items.locations[source];
        const Uid source_uid = serakki::item::definition_uid(session.items, session.config->items, source);
        const Uid target_uid = serakki::item::definition_uid(session.items, session.config->items, target);

        /*
         * Reserve the parent record first so it is published before records
         * made by its branches.
         */
        const std::uint32_t record_index = serakki::record::reserve(records);
        const auto population_mark = serakki::undo::mark(session.journal);
        const auto status =
            serakki::contact::apply(session, records, population_mark, source, target, *rule, random, scratch, inputs);
        if (!status) {
            throw serakki::outcome::failure(status.error());
        }

        result.interaction = InteractionRecord{
            source_location.space,
            command.source,
            source_uid,
            command.target,
            target_uid,
            rule->uid,
            rule->on == serakki::contact::Direction::receive,
            false,
            {},
        };
        serakki::record::fill(records, record_index, result.interaction);
        if (const Slot live = serakki::item::find(items, command.source); live != kNoSlot) {
            result.source_after = serakki::record::store_capture(
                records,
                serakki::item::state::capture(session.items, session.config->items, session.header, live, true)
            );
        }
        if (const Slot live = serakki::item::find(items, command.target); live != kNoSlot) {
            result.target_after = serakki::record::store_capture(
                records,
                serakki::item::state::capture(session.items, session.config->items, session.header, live, true)
            );
        }
        return result;
    }

} // namespace serakki::receive
