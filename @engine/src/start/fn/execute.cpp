#include "start/fn/execute.hpp"
#include "config/schema/config.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item/schema/items.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/spaces.hpp"
#include "start/schema/definition.hpp"

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace serakki::start {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    void execute(serakki::session::Session &session, serakki::record::Records &records) {
        const auto &spaces = session.spaces;
        const auto item_count = session.items.live_count;
        if (session.header.current_space != 0 || item_count != 0 || spaces.live_count != 0) {
            throw error::make(
                WireErrorCode::runtime_not_empty,
                {{FailureField::item_count, static_cast<std::uint64_t>(item_count)}},
                "The Game runtime is already initialized."
            );
        }

        const auto &definition = session.config->start;
        for (const auto &space_reference : definition.initial_spaces) {
            if (!definition::found(space_reference)) {
                throw error::make(
                    WireErrorCode::space_not_found,
                    {{FailureField::space_uid, space_reference.uid}},
                    "Initial Space definition is missing."
                );
            }
            (void)serakki::space::ensure_global(session, space_reference.index, &records);
        }

        const auto home_uid = definition.current_space.uid;
        const Slot home_slot = serakki::space::address::find(spaces.by_address, {0, home_uid});
        if (home_slot == kNoSlot) {
            throw error::make(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, home_uid}},
                "Home Space was not initialized."
            );
        }
        serakki::space::navigation::set_current(session, spaces.rows[home_slot].id);
    }

} // namespace serakki::start
