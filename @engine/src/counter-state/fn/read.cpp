#include "counter-state/fn/read.hpp"

#include "counter-state/schema/counter_state.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/contains.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"

#include <cstdint>
#include <optional>

namespace serakki::counter::state::skb3 {

    CounterState read(serakki::skb3::Reader &reader, bool &invalid_numbers) {
        namespace bytes = serakki::skb3::reader;
        const std::uint8_t bounds_mask = bytes::flags(reader, kHasMin | kHasMax);
        const auto value = admit(bytes::zigzag(reader));
        CounterState state{value.value_or(Value{}), {}};
        if (!value) {
            invalid_numbers = true;
        }

        if (bounds_mask & kHasMin) {
            const auto minimum = admit(bytes::zigzag(reader));
            if (!minimum) {
                invalid_numbers = true;
            } else {
                state.bounds.minimum = minimum->units;
                state.bounds.mask |= kHasMin;
            }
        }
        if (bounds_mask & kHasMax) {
            const auto maximum = admit(bytes::zigzag(reader));
            if (!maximum) {
                invalid_numbers = true;
            } else {
                state.bounds.maximum = maximum->units;
                state.bounds.mask |= kHasMax;
            }
        }
        if (reader.failed) {
            bytes::require_complete(reader);
        }
        if (!contains(state.bounds, state.value)) {
            invalid_numbers = true;
        }
        return state;
    }

} // namespace serakki::counter::state::skb3
