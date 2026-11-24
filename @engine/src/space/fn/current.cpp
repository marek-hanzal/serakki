#include "space/fn/current.hpp"

#include "config/schema/config.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <memory>
#include <vector>

namespace serakki::space {

    Current current(const serakki::session::Session &session) noexcept {
        const auto id = session.header.current_space;
        const auto &spaces = session.spaces;
        const auto slot = serakki::space::find(spaces, id);
        return {
            .id = id,
            .definition_uid =
                slot != slot::kNoSlot ? session.config->spaces.entries[spaces.rows[slot].active_def].uid : 0,
        };
    }

} // namespace serakki::space
