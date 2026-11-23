#pragma once

#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

namespace neon {

/*
 * An authored UID and its dense index in the compiled Config. A missing
 * definition retains the UID so the caller can decide when to reject it.
 */
struct DefRef {
    /* Authored identity used for validation, with zero reserved for omission. */
    serakki::uid::Uid uid = 0;

    /* Index in the referenced definition table, or kNoDef if it did not resolve. */
    DefIdx idx = kNoDef;

    /* True when the reference has a definition in its catalog. */
    [[nodiscard]] constexpr bool found() const noexcept { return idx != kNoDef; }
    friend constexpr bool operator==(DefRef, DefRef) noexcept = default;
};

}
