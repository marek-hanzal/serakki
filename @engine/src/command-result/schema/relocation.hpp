#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::command::result {

/*
 * Returns both cells so Studio can settle a relocation of this exact Item.
 */
struct RelocationResult {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid def_uid = 0;
    serakki::board::location::Location previous{};
    serakki::board::location::Location location{};
};

}
