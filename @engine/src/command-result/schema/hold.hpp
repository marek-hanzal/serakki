#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::command::result {

/*
 * Pairs the admitted Item with the hold identity the host can release.
 */
struct HoldResult {
    serakki::identity::Identity item = 0;
    serakki::identity::Identity hold = 0;
};

}
