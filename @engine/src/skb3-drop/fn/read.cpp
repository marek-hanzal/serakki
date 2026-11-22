#include "skb3-drop/fn/read.hpp"

#include "interaction-view/schema/target.hpp"
#include "board-location/schema/location.hpp"
#include "movement/movement.hpp"
#include "uid/schema/uid.hpp"
#include "skb3-location/fn/read.hpp"
#include "skb3-reader/fn/read.hpp"

#include <optional>

namespace serakki::skb3::drop {

serakki::interaction::view::Target read_target(Reader &reader) noexcept {
    serakki::interaction::view::Target target{location::read(reader), {}};
    if (reader::boolean(reader)) {
        target.occupant = neon::SemanticDropOccupant{reader::safe_int(reader, true), reader::uid(reader)};
    }
    return target;
}

neon::SemanticDropCommand read_semantic(Reader &reader, serakki::identity::Identity hold) noexcept {
    const serakki::identity::Identity item = reader::safe_int(reader, true);
    const serakki::uid::Uid definition = reader::uid(reader);
    const auto location = location::read(reader);
    const auto target = read_target(reader);
    return {hold, {item, definition, location}, target.location, target.occupant};
}

neon::ExactDropCommand read_exact(Reader &reader) noexcept {
    const serakki::identity::Identity hold = reader::boolean(reader) ? reader::safe_int(reader, true) : 0;
    const serakki::identity::Identity item = reader::safe_int(reader, true);
    const serakki::identity::Identity revision = reader::safe_int(reader, true);
    const auto location = location::read(reader);
    const auto target = location::read(reader);
    std::optional<neon::ExactDropOccupant> occupant;
    if (reader::boolean(reader)) {
        occupant = neon::ExactDropOccupant{reader::safe_int(reader, true), reader::safe_int(reader, true)};
    }
    return {hold, {item, revision, location}, target, occupant};
}

}
