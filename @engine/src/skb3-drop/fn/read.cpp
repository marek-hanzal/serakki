#include "skb3-drop/fn/read.hpp"
#include "interaction-view/schema/target.hpp"
#include "skb3/service/reader.hpp"
#include "board-location/schema/location.hpp"
#include "movement/movement.hpp"
#include "uid/schema/uid.hpp"

#include <optional>

namespace serakki::skb3::drop {

serakki::interaction::view::Target read_target(Reader &reader) noexcept {
    serakki::interaction::view::Target target{reader.read_loc(), {}};
    if (reader.read_bool()) {
        target.occupant = neon::SemanticDropOccupant{reader.safe_int(true), reader.uid()};
    }
    return target;
}

neon::SemanticDropCommand read_semantic(Reader &reader, serakki::identity::Identity hold) noexcept {
    const serakki::identity::Identity item = reader.safe_int(true);
    const serakki::uid::Uid definition = reader.uid();
    const auto location = reader.read_loc();
    const auto target = read_target(reader);
    return {hold, {item, definition, location}, target.location, target.occupant};
}

neon::ExactDropCommand read_exact(Reader &reader) noexcept {
    const serakki::identity::Identity hold = reader.read_bool() ? reader.safe_int(true) : 0;
    const serakki::identity::Identity item = reader.safe_int(true);
    const serakki::identity::Identity revision = reader.safe_int(true);
    const auto location = reader.read_loc();
    const auto target = reader.read_loc();
    std::optional<neon::ExactDropOccupant> occupant;
    if (reader.read_bool()) {
        occupant = neon::ExactDropOccupant{reader.safe_int(true), reader.safe_int(true)};
    }
    return {hold, {item, revision, location}, target, occupant};
}

}
