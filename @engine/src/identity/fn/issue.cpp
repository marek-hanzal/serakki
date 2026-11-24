#include "identity/fn/issue.hpp"

#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "integer/constant/max_safe.hpp"

#include <string>

namespace serakki::identity {

    Identity issue(Identity &cursor) {
        if (cursor >= integer::kMaxSafe) {
            throw error::make(serakki::error::WireErrorCode::invalid_runtime, "Runtime identity cursor exhausted.");
        }
        return ++cursor;
    }

} // namespace serakki::identity
