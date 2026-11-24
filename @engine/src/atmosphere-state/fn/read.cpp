#include "atmosphere-state/fn/read.hpp"

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "skb3-reader/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <cstdint>
#include <limits>
#include <optional>

namespace serakki::atmosphere::state::skb3 {

    namespace wire = serakki::skb3;

    std::optional<AtmosphereTransitionState> read(serakki::skb3::Reader &reader, bool &invalid_numbers) {
        const serakki::uid::Uid source_atmosphere_uid = wire::reader::uid(reader);
        const auto duration_ms = wire::reader::safe_int(reader, false);
        const auto elapsed_ms = wire::reader::safe_int(reader, false);
        if (std::max(duration_ms, elapsed_ms) > std::numeric_limits<std::uint32_t>::max()) {
            invalid_numbers = true;
            return std::nullopt;
        }
        return AtmosphereTransitionState{
            source_atmosphere_uid,
            static_cast<std::uint32_t>(duration_ms),
            static_cast<std::uint32_t>(elapsed_ms),
        };
    }

} // namespace serakki::atmosphere::state::skb3
