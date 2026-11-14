#pragma once

#include <cstdint>
#include <memory_resource>
#include <string>
#include <string_view>

namespace serakki {
// Exact JSON.stringify string escaping for the seed contract, without a JSON DOM.
void encode_interval_seed(std::pmr::string &seed, std::pmr::string &pulse, std::string_view item_id,
                          std::string_view item_uid, std::string_view interval_uid,
                          std::uint64_t ordinal);
void encode_job_seed(std::pmr::string &seed, std::string_view job_id, std::string_view owner_id,
                     std::string_view production_uid);
} // namespace serakki
