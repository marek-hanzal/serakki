#pragma once

#include <cstdint>

namespace serakki::skb3::control {

    /*
     * Identifies a change to the host's observation of the Session.
     */
    enum class Operation : std::uint32_t {
        view_set = 128,
        interaction_target = 129,
        publication_consume = 130,
    };

} // namespace serakki::skb3::control
