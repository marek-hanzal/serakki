#include "interaction-view/fn/read.hpp"

#include "board-location/fn/read.hpp"
#include "drop/schema/semantic_occupant.hpp"
#include "interaction-view/schema/target.hpp"
#include "skb3-reader/fn/read.hpp"

#include <optional>

namespace serakki::interaction::view::skb3 {

    namespace wire = serakki::skb3;

    Target read(serakki::skb3::Reader &reader) noexcept {
        Target target{serakki::board::location::skb3::read(reader), {}};
        if (wire::reader::boolean(reader)) {
            target.occupant =
                serakki::drop::SemanticOccupant{wire::reader::safe_int(reader, true), wire::reader::uid(reader)};
        }
        return target;
    }

} // namespace serakki::interaction::view::skb3
