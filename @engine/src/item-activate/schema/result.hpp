#pragma once

#include <cstdint>

namespace serakki::item::activate {

    /*
     * Outcome of applying the live Item's UI trigger. The host uses it to
     * settle the invocation and SKB3 writes its value as one byte.
     */
    enum class Result : std::uint8_t {
        open_detail = 1, /* Show the authored Detail without starting a Job. */
        accepted = 2,    /* Production admitted and started the Job. */
        stale = 3,       /* The referenced Item no longer matches the Board. */
    };

} // namespace serakki::item::activate
