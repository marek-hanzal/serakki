#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::config {

    struct Builder;

    /*
     * Reserves an authored definition UID across domains during Construct.
     * A second definition with the same UID rejects the Config.
     */
    void claim(Builder &builder, uid::Uid definition_uid);

} // namespace serakki::config
