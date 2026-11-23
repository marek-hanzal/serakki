#include "game-start/fn/execute.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "definition/schema/def_ref.hpp"

#include <cstdint>
#include <string>
#include <vector>

namespace serakki::game::start {

using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;
using neon::kNoSlot;
using serakki::slot::Slot;

void execute(serakki::runtime::Runtime &runtime, serakki::record::Records &records) {
    const auto &spaces = runtime.spaces();
    const auto item_count = runtime.items().count();
    if (runtime.current_space() != 0 || item_count != 0 || spaces.count() != 0) {
        throw Failure(
            WireErrorCode::runtime_not_empty,
            {{FailureField::item_count, static_cast<std::uint64_t>(item_count)}},
            "The Game runtime is already initialized."
        );
    }

    const auto &definition = runtime.config().start();
    for (const auto &space_reference : definition.initial_spaces) {
        if (!space_reference.found()) {
            throw Failure(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, space_reference.uid}},
                "Initial Space definition is missing."
            );
        }
        (void)runtime.ensure_global_space(space_reference.idx, &records);
    }

    const auto home_uid = definition.current_space.uid;
    const Slot home_slot = spaces.find(0, home_uid);
    if (home_slot == kNoSlot)
        throw Failure(
            WireErrorCode::space_not_found,
            {{FailureField::space_uid, home_uid}},
            "Home Space was not initialized."
        );
    runtime.set_current_space(spaces[home_slot].id);
}

}
