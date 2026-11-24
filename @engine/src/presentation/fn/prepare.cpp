#include "presentation/fn/prepare.hpp"

#include "board-location/schema/location.hpp"
#include "board-view/schema/notice.hpp"
#include "board/fn/occupant.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "detail-subject/schema/subject.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "integer/constant/max_safe.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/fn/collect.hpp"
#include "presentation/schema/command.hpp"
#include "presentation/schema/delta.hpp"
#include "presentation/schema/navigation.hpp"
#include "presentation/schema/scratch.hpp"
#include "presentation/schema/state.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/current.hpp"
#include "space/fn/find.hpp"
#include "space/schema/current.hpp"
#include "space/schema/spaces.hpp"
#include "start/schema/definition.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <string>
#include <variant>
#include <vector>

namespace serakki::presentation {

    using serakki::counter::record::CounterChangeRecord;
    using serakki::identity::Identity;
    using serakki::item::record::InteractionRecord;
    using serakki::item::record::MoveRecord;
    using serakki::item::record::PlaceRecord;
    using serakki::item::record::RemoveRecord;
    using serakki::item::record::SpawnRecord;
    using serakki::slot::Slot;
    using serakki::space::record::NavigationRecord;
    using serakki::space::record::ResetRecord;

    Delta prepare(
        const State &state,
        const serakki::session::Session &session,
        const Command &command,
        Scratch &scratch
    ) {
        Delta delta{};
        delta.steps = command.steps;
        const auto &items = session.items;
        const auto &spaces = session.spaces;
        const auto &subject = state.subject;
        const auto &records = command.records;

        if (state.watch && !subject.removed && serakki::item::find(items, subject.item_id) == slot::kNoSlot) {
            const serakki::item::state::ItemState *removed = nullptr;
            for (std::uint32_t index : command.published) {
                if (const auto *removal = std::get_if<RemoveRecord>(&records.entries[index])) {
                    const auto &capture = records.captures[removal->capture];
                    if (capture.id == subject.item_id) {
                        removed = &capture;
                    }
                }
            }
            if (removed) {
                const auto &location = removed->location;
                const Slot space_slot = serakki::space::find(spaces, location.space);
                const Slot successor = space_slot != slot::kNoSlot
                                           ? serakki::board::occupant(spaces.rows[space_slot], location.x, location.y)
                                           : slot::kNoSlot;
                delta.subject = successor != slot::kNoSlot
                                    ? serakki::detail::subject::Subject{items.ids[successor], {}, 0}
                                    : serakki::detail::subject::Subject{removed->id, *removed, command.sequence};
            }
        }

        const auto current_space = serakki::space::current(session);
        const Identity space = current_space.id;
        bool initialized = false;
        bool rebuilt = false;
        const NavigationRecord *navigation = nullptr;

        /* A single pass finds Board boundaries and the origins needed by facts. */
        scratch.origins.clear();
        scratch.moved_items.clear();
        const bool want_hints = !state.reset_pending && (state.observation || state.watch);
        for (std::uint32_t index : command.published) {
            const auto &record = records.entries[index];
            if (std::holds_alternative<CounterChangeRecord>(record)) {
                continue;
            }
            if (const auto *reset = std::get_if<ResetRecord>(&record)) {
                if (reset->space == space) {
                    initialized = initialized || reset->initialization;
                    rebuilt = rebuilt || !reset->initialization;
                }
            } else if (const auto *entry = std::get_if<NavigationRecord>(&record)) {
                if (!navigation) {
                    navigation = entry;
                }
            } else if (want_hints) {
                if (const auto *interaction = std::get_if<InteractionRecord>(&record)) {
                    if (interaction->space == space && interaction->via_move) {
                        if (interaction->source <= command.base_cursor) {
                            scratch.origins.push_back(interaction->source);
                        }
                        if (interaction->target <= command.base_cursor) {
                            scratch.origins.push_back(interaction->target);
                        }
                    }
                } else if (const auto *placement = std::get_if<PlaceRecord>(&record)) {
                    if (placement->location.space == space && placement->origin &&
                        placement->origin <= command.base_cursor) {
                        scratch.origins.push_back(placement->origin);
                    }
                } else if (const auto *spawn = std::get_if<SpawnRecord>(&record)) {
                    if (spawn->location.space == space && spawn->origin && spawn->origin <= command.base_cursor) {
                        scratch.origins.push_back(spawn->origin);
                    }
                } else if (const auto *move = std::get_if<MoveRecord>(&record)) {
                    if (move->location.space == space) {
                        scratch.moved_items.push_back(move->item);
                    }
                }
            }
        }

        delta.board_retired = command.before_space != current_space || initialized || rebuilt;
        delta.reset = delta.board_retired;

        if (state.observation && command.sequence > state.observed_after && (navigation || rebuilt)) {
            if (navigation) {
                delta.navigation = Navigation{command.sequence, initialized};
                if (navigation->destroyed_def != 0) {
                    const auto home_uid = session.config->start.current_space.uid;
                    const Slot home = serakki::space::address::find(spaces.by_address, {0, home_uid});
                    delta.notice = serakki::board::view::Notice{
                        command.sequence,
                        current_space.definition_uid,
                        navigation->destroyed_def,
                        home != slot::kNoSlot && spaces.rows[home].id == space,
                    };
                }
            }
            if (rebuilt && !delta.notice) {
                delta.notice = serakki::board::view::Notice{command.sequence, current_space.definition_uid, 0, false};
            }
        }

        if ((delta.reset && (state.epoch == integer::kMaxSafe || state.reset_revision == integer::kMaxSafe)) ||
            command.steps > integer::kMaxSafe - state.steps) {
            throw error::make(serakki::error::WireErrorCode::invalid_runtime, "Presentation counter exhausted.");
        }
        if (!want_hints || delta.reset) {
            return delta;
        }

        collect(state, items, space, command, scratch, delta);
        if (delta.reset && state.reset_revision == integer::kMaxSafe) {
            throw error::make(serakki::error::WireErrorCode::invalid_runtime, "Presentation reset counter exhausted.");
        }
        return delta;
    }

} // namespace serakki::presentation
