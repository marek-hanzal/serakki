#include "drop/fn/classify.hpp"
#include "board-location/schema/location.hpp"
#include "board/fn/occupant.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/select.hpp"
#include "drop/schema/exact_command.hpp"
#include "drop/schema/kind.hpp"
#include "drop/schema/plan.hpp"
#include "drop/schema/reason.hpp"
#include "drop/schema/semantic_command.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/contains.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <memory>
#include <type_traits>
#include <vector>

namespace serakki::drop {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::session::Session;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    namespace {

        /*
         * Shares admission and failure precedence across the two command forms.
         * Only a semantic Drop carries a hold. Exact drops to the source cell are
         * ignored even if the observed revision no longer matches.
         */
        template <typename DropCommand> Plan classify_command(const Session &session, const DropCommand &command) {
            constexpr bool exact = std::is_same_v<DropCommand, ExactCommand>;
            auto reject = [](Reason reason) -> Plan {
                return {Kind::reject, reason, kNoSlot, kNoSlot, {}};
            };

            const auto &items = session.items;
            const Slot source = serakki::item::find(items, command.source.id);
            Identity hold = 0;
            if constexpr (!exact) {
                hold = command.hold;
            }
            if (hold && (source == kNoSlot || items.holds[source] != hold)) {
                return reject(Reason::stale_source);
            }

            const bool same_location = (command.source.location == command.target);
            if constexpr (exact) {
                if (same_location) {
                    return {Kind::ignored, {}, kNoSlot, kNoSlot, {}};
                }
            }
            if (source == kNoSlot) {
                return reject(Reason::stale_source);
            }
            if constexpr (exact) {
                if (items.revisions[source] != command.source.revision) {
                    return reject(Reason::stale_source);
                }
            } else {
                if (serakki::item::definition_uid(session.items, session.config->items, source) !=
                    command.source.def_uid) {
                    return reject(Reason::stale_source);
                }
            }
            if (items.holds[source] != 0 && items.holds[source] != hold) {
                return reject(Reason::blocked);
            }
            if (items.locations[source] != command.source.location) {
                return reject(Reason::stale_source);
            }
            if (same_location) {
                return {Kind::ignored, {}, source, kNoSlot, {}};
            }

            if (!command.occupant) {
                if (items.locations[source].space != command.target.space) {
                    return reject(Reason::invalid_target);
                }
                const Slot space = serakki::space::find(session.spaces, command.target.space);
                if (space == kNoSlot) {
                    throw error::make(
                        WireErrorCode::space_not_found,
                        {{FailureField::space, command.target.space}},
                        "Space instance is missing."
                    );
                }
                const auto &board = session.spaces.rows[space];
                const Slot occupant = serakki::board::occupant(board, command.target.x, command.target.y);
                if (occupant != kNoSlot && items.ids[occupant] != command.source.id) {
                    return reject(Reason::occupied);
                }
                if (!serakki::space::contains(
                        session.config->spaces.entries[board.active_def],
                        command.target.x,
                        command.target.y
                    )) {
                    return reject(Reason::invalid_target);
                }
                return {Kind::move, {}, source, kNoSlot, {}};
            }

            const Slot target = serakki::item::find(items, command.occupant->id);
            if (target == kNoSlot) {
                return reject(Reason::stale_target);
            }
            if constexpr (exact) {
                if (items.revisions[target] != command.occupant->revision) {
                    return reject(Reason::stale_target);
                }
            } else {
                if (serakki::item::definition_uid(session.items, session.config->items, target) !=
                    command.occupant->def_uid) {
                    return reject(Reason::stale_target);
                }
            }
            if (items.holds[target] != 0) {
                return reject(Reason::blocked);
            }
            if (items.locations[target] != command.target) {
                return reject(Reason::stale_target);
            }
            if (items.locations[source].space != command.target.space) {
                return reject(Reason::invalid_target);
            }
            const auto *contact =
                serakki::contact::select(*session.config, items.definitions[source], items.definitions[target]);
            return {contact ? Kind::interaction : Kind::swap, {}, source, target, contact};
        }

    } // namespace

    Plan classify(const Session &session, const SemanticCommand &command) {
        return classify_command(session, command);
    }

    Plan classify(const Session &session, const ExactCommand &command) {
        return classify_command(session, command);
    }

} // namespace serakki::drop
