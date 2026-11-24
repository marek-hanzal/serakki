#include "drop/fn/read.hpp"

#include "board-location/fn/read.hpp"
#include "board-location/schema/location.hpp"
#include "drop/schema/exact_command.hpp"
#include "drop/schema/exact_occupant.hpp"
#include "drop/schema/exact_source.hpp"
#include "drop/schema/semantic_command.hpp"
#include "drop/schema/semantic_occupant.hpp"
#include "identity/schema/identity.hpp"
#include "interaction-view/fn/read.hpp"
#include "interaction-view/schema/target.hpp"
#include "item-reference/schema/board.hpp"
#include "skb3-reader/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <optional>

namespace serakki::drop::skb3 {

    namespace wire = serakki::skb3;

    serakki::drop::SemanticCommand read_semantic(serakki::skb3::Reader &reader) noexcept {
        const serakki::identity::Identity item = wire::reader::safe_int(reader, true);
        const serakki::uid::Uid definition = wire::reader::uid(reader);
        const auto location = serakki::board::location::skb3::read(reader);
        const auto target = serakki::interaction::view::skb3::read(reader);
        return {0, {item, definition, location}, target.location, target.occupant};
    }

    serakki::drop::ExactCommand read_exact(serakki::skb3::Reader &reader) noexcept {
        const serakki::identity::Identity item = wire::reader::safe_int(reader, true);
        const serakki::identity::Identity revision = wire::reader::safe_int(reader, true);
        const auto location = serakki::board::location::skb3::read(reader);
        const auto target = serakki::board::location::skb3::read(reader);
        std::optional<serakki::drop::ExactOccupant> occupant;
        if (wire::reader::boolean(reader)) {
            occupant = serakki::drop::ExactOccupant{wire::reader::safe_int(reader, true),
                                                    wire::reader::safe_int(reader, true)};
        }
        return {{item, revision, location}, target, occupant};
    }

} // namespace serakki::drop::skb3
