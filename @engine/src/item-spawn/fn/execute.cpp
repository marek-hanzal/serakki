#include "item-spawn/fn/execute.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "grid-position/schema/position.hpp"
#include "identity/schema/identity.hpp"
#include "item-spawn/schema/result.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/schema/items.hpp"
#include "placement/fn/plan.hpp"
#include "placement/schema/kind.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"

#include <memory>
#include <optional>
#include <span>
#include <string>
#include <utility>
#include <vector>

namespace serakki::item::spawn {

    using serakki::definition::kNoIndex;
    using serakki::error::FailureField;
    using serakki::error::FailureRef;
    using serakki::error::WireErrorCode;
    using serakki::grid::Position;
    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::uid::Uid;

    Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        Uid item_uid,
        const std::optional<serakki::board::location::Location> &origin,
        serakki::random::State &random,
        serakki::placement::Scratch &scratch
    ) {
        const auto &config = *session.config;
        const definition::Index item_definition = serakki::item::find(config.items, item_uid);
        if (item_definition == kNoIndex) {
            throw error::make(
                WireErrorCode::item_not_found,
                {{FailureField::item_uid, item_uid}},
                "Item definition is missing."
            );
        }

        const Identity space_id = origin ? origin->space : session.header.current_space;
        const Slot space_slot = serakki::space::find(session.spaces, space_id);
        if (space_slot == kNoSlot) {
            std::vector<FailureRef> references;
            if (space_id) {
                references.emplace_back(FailureField::space, space_id);
            }
            throw error::make(WireErrorCode::space_not_found, std::move(references), "Space has no active Board.");
        }

        const auto &space = session.spaces.rows[space_slot];
        const auto &definition = config.spaces.entries[space.active_def];
        const Position anchor =
            origin ? Position{origin->x, origin->y} : Position{definition.width / 2U, definition.height / 2U};
        const auto cells = serakki::placement::plan(
            space,
            definition,
            anchor,
            serakki::placement::Kind::drop,
            1,
            std::nullopt,
            random,
            scratch
        );
        if (!cells) {
            throw error::make(
                WireErrorCode::placement_unavailable,
                {{FailureField::reason, "board:full"}},
                "board:full"
            );
        }

        const Position cell = cells->front();
        const Slot item_slot = serakki::item::create(session, item_definition, space_slot, cell.x, cell.y);
        serakki::record::append(
            records,
            serakki::item::record::SpawnRecord{session.items.ids[item_slot], item_uid, 0, {cell, space_id}}
        );
        return {item_slot};
    }

} // namespace serakki::item::spawn
