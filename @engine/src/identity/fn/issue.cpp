#include "identity/fn/issue.hpp"

#include "error/failure.hpp"
#include "kernel/types.hpp"

#include <string>

namespace serakki::identity {

Identity issue(Identity &cursor) {
    if (cursor >= neon::kMaxSafeInt)
        throw neon::Failure(neon::WireErrorCode::invalid_runtime, "Runtime identity cursor exhausted.");
    return ++cursor;
}

}
