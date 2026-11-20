#pragma once

#include <boost/describe.hpp>
#include <cstdint>

namespace serakki::inline next {
    // What activating a Board Item did: nothing but opening its Detail, start its
    // one Line, or nothing because the Item was not as the player saw it.
    enum class ActivationResult : std::uint8_t { open_detail = 1, accepted = 2, stale = 3 };
    BOOST_DESCRIBE_ENUM(ActivationResult, open_detail, accepted, stale)
} // namespace serakki::inline next
