#include "space-navigation/fn/apply.hpp"
#include "definition/schema/reference.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "outcome-plan/schema/navigation.hpp"
#include "outcome/schema/refusal.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-destination/fn/ensure.hpp"
#include "space-destination/schema/kind.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"

#include <expected>
#include <utility>
#include <vector>

namespace serakki::space::navigation {

    serakki::outcome::Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Navigation &effect
    ) {
        const auto &destination = effect.dest;
        const auto &spaces = session.spaces;
        serakki::slot::Slot target_slot = slot::kNoSlot;
        switch (destination.kind) {
        case serakki::space::destination::Kind::previous:
            if (destination.captured_space == 0) {
                return {};
            }
            target_slot = serakki::space::find(spaces, destination.captured_space);
            break;
        case serakki::space::destination::Kind::global:
        case serakki::space::destination::Kind::inventory: {
            const auto owner_id =
                destination.kind == serakki::space::destination::Kind::inventory ? destination.owner_id : 0;
            auto target = serakki::space::destination::ensure(session, records, destination.space, owner_id);
            if (!target) {
                return std::unexpected(std::move(target.error()));
            }
            target_slot = *target;
            break;
        }
        case serakki::space::destination::Kind::parent:
            return {};
        }

        if (target_slot == slot::kNoSlot) {
            return {};
        }
        const auto current_space = session.header.current_space;
        const auto target_space = spaces.rows[target_slot].id;
        if (current_space == target_space) {
            return {};
        }
        serakki::space::navigation::set_current(session, target_space);
        serakki::record::append(records, serakki::space::record::NavigationRecord{current_space, target_space, 0});
        return {};
    }

} // namespace serakki::space::navigation
