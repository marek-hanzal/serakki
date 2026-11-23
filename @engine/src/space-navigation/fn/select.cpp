#include "space-navigation/fn/select.hpp"

#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "space/fn/find.hpp"
#include "runtime/service/runtime.hpp"

#include <string>

namespace serakki::space::navigation {

void select(serakki::runtime::Runtime &runtime, serakki::identity::Identity space) {
    if (serakki::space::find(runtime.spaces(), space) == neon::kNoSlot) {
        throw neon::Failure(
            neon::WireErrorCode::space_not_found, {{neon::FailureField::space, space}}, "Space not initialized."
        );
    }
    runtime.set_current_space(space);
}

}
