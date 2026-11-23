#pragma once

#include "outcome/schema/compiled.hpp"
#include "outcome/schema/order_target.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::outcome {

/* Requests production on Self or another eligible producer. */
struct Order {
    /* Selects which live producer can take the request. */
    Compiled<OrderTarget> target = OrderTarget{};

    /* Authored Recipe to resolve on that producer. */
    Compiled<uid::Uid> recipe_uid = 0;
};

}
