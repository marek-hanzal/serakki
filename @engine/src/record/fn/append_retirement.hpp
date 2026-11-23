#pragma once

#include <cstdint>
#include <optional>

namespace serakki::runtime::retirement {
struct Report;
}

namespace serakki::record {

struct Records;

/*
 * Records the facts from retiring one Item tree. Runtime supplies the
 * root first so the returned capture can serve as the command's result.
 */
std::optional<std::uint32_t> append_retirement(Records &records, serakki::runtime::retirement::Report &&report);

}
