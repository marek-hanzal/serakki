#pragma once

#include "uid/schema/uid.hpp"

#include <unordered_set>
#include <vector>

namespace serakki::config {

    struct Config;

    /*
     * State shared by the Construct compilation phases. Each phase fills its
     * own catalog and can bind references to definitions already registered.
     * The UID reservations are needed only while admitting authored content.
     */
    struct Builder {
        /* Definition catalogs at their current stage of compilation. */
        const Config &config;

        /* Project-wide UID pool checked as each definition is admitted. */
        std::unordered_set<uid::Uid> owned_uids;

        /* Logical groups inside Conditions, reserved before compiling Item rules. */
        std::vector<uid::Uid> rule_group_uids;
    };

} // namespace serakki::config
