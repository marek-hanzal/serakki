#pragma once

#include "condition/schema/result.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::error {

/* Explains why a matched Apply or Receive rule could not run. */
struct InteractionFailureDetail {
    /* Authored rule whose application was refused. */
    uid::Uid rule_uid = 0;

    /* Whether the rule belongs to the receiving Item. */
    bool receiver = false;

    /* The participant whose state changed, or zero for a blocked Condition. */
    identity::Identity changed_item = 0;

    /* Witness for the blocked Condition when no participant changed. */
    condition::Result condition{};
};

}
