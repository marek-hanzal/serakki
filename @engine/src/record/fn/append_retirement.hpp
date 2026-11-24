#pragma once

#include <cstdint>
#include <optional>

namespace serakki::retirement {
    struct Report;
}

namespace serakki::record {

    struct Records;

    /*
     * Records the facts from retiring one Item tree. Session supplies the
     * root first so the returned capture can serve as the command's result.
     */
    std::optional<std::uint32_t> append_retirement(Records &records, serakki::retirement::Report &&report);

} // namespace serakki::record
