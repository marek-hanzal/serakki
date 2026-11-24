#include "space-reset/fn/replace.hpp"
#include "space-reset/fn/apply.hpp"
#include "config/schema/config.hpp"
#include "definition/fn/found.hpp"
#include "outcome-plan/schema/reset.hpp"
#include "outcome/schema/refusal.hpp"
#include "space/fn/find.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space/schema/spaces.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/reference.hpp"
#include "start/schema/definition.hpp"

#include <expected>
#include <string>
#include <memory>

namespace serakki::space::reset {

serakki::outcome::Status apply(
    serakki::session::Session &session,
    serakki::record::Records &records,
    const serakki::outcome::plan::Reset &effect
) {
    if (!definition::found(effect.new_def)) {
        return std::unexpected(serakki::outcome::Refusal{
            serakki::outcome::SpaceRefusal{0, effect.new_def.uid}, "Reset Space definition is missing."
        });
    }

    const auto &spaces = session.spaces;
    const auto &target = effect.target_global_def;
    serakki::slot::Slot target_slot = slot::kNoSlot;
    if (target.uid != 0) {
        if (!definition::found(target)) {
            return std::unexpected(serakki::outcome::Refusal{
                serakki::outcome::SpaceRefusal{0, target.uid}, "Reset target Space definition is missing."
            });
        }
        target_slot = serakki::space::address::find(spaces.by_address, {0, target.uid});
        if (target_slot == slot::kNoSlot) {
            return std::unexpected(serakki::outcome::Refusal{
                serakki::outcome::SpaceRefusal{0, target.uid}, "Reset target Space is not initialized."
            });
        }
    } else {
        target_slot = serakki::space::find(spaces, effect.target_space_id);
        if (target_slot == slot::kNoSlot) return {};
    }

    serakki::space::reset::replace(
        session, target_slot, effect.new_def.index, records, session.config->start.current_space.uid
    );
    return {};
}

}
