#include "production-input/fn/allocate.hpp"

#include "production-input/fn/match.hpp"
#include "production-input/schema/claim.hpp"
#include "production-input/schema/index.hpp"
#include "production-input/schema/request.hpp"
#include "production-input/schema/scratch.hpp"
#include "production-input/schema/source.hpp"
#include "slot/schema/slot.hpp"

#include <cstddef>
#include <cstdint>
#include <expected>
#include <optional>
#include <span>
#include <vector>

namespace serakki::production::input {

    std::expected<std::span<const Claim>, Index> allocate(
        const serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        const serakki::recipe::Recipe &recipe,
        Scratch &scratch
    ) {
        scratch.claims.clear();
        if (const auto shortage = match(session, owner_slot, recipe, scratch)) {
            return std::unexpected(*shortage);
        }

        scratch.claims.reserve(scratch.sources.size());
        for (Index input = 0; input < scratch.requests.size(); ++input) {
            const auto &request = scratch.requests[input];
            for (std::size_t offset = 0; offset < request.candidate_count; ++offset) {
                const std::uint32_t source_index = scratch.candidates[request.candidate_begin + offset];
                if (scratch.owners[source_index] == input) {
                    const auto &source = scratch.sources[source_index];
                    scratch.claims.push_back({source.slot, source.id});
                }
            }
        }
        return std::span<const Claim>{scratch.claims};
    }

} // namespace serakki::production::input
