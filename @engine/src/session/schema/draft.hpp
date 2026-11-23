#pragma once

#include "interaction/schema/pending.hpp"
#include "random/service/random_service.hpp"

namespace serakki::session {

/*
 * Tentative state for one command. Random draws, preferences and gesture
 * starts take effect when the Runtime savepoint commits. A requested
 * retirement is also available after rollback, when a restored hold may
 * still need to be released.
 */
struct Draft {
    /* Starts from the Session stream so rejected commands can discard their draws. */
    serakki::random::RandomService random;

    /* Starts from the committed preference so only a preference command changes it. */
    bool simple_mode;

    /* Carries the gesture start or retirement from dispatch to settlement. */
    serakki::interaction::Pending interaction;
};

}
