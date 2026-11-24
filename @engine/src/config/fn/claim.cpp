#include "config/fn/claim.hpp"

#include "config/schema/builder.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"

#include <string>
#include <unordered_set>
#include <utility>

namespace serakki::config {

    void claim(Builder &builder, uid::Uid definition_uid) {
        if (!builder.owned_uids.insert(definition_uid).second) {
            throw error::make(
                serakki::error::WireErrorCode::invalid_message,
                "Owned AuthorUID definitions must be globally unique."
            );
        }
    }

} // namespace serakki::config
