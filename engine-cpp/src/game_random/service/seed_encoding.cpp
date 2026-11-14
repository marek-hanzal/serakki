#include "game_random/service/seed_encoding.hpp"
#include "js_text/service/append_json_text.hpp"

#include <array>
#include <charconv>
#include <stdexcept>

namespace serakki {
void encode_interval_seed(std::pmr::string &seed, std::pmr::string &pulse, std::string_view item_id,
                          std::string_view item_uid, std::string_view interval_uid,
                          std::uint64_t ordinal) {
    pulse.clear();
    pulse += "[\"item-interval\",";
    append_json_text(pulse, item_id);
    pulse += ',';
    append_json_text(pulse, item_uid);
    pulse += ',';
    append_json_text(pulse, interval_uid);
    pulse += ',';
    std::array<char, 20> number{};
    const auto encoded = std::to_chars(number.data(), number.data() + number.size(), ordinal);
    if (encoded.ec != std::errc{})
        throw std::logic_error("An Interval ordinal did not fit its seed buffer");
    pulse.append(number.data(), static_cast<std::size_t>(encoded.ptr - number.data()));
    pulse += ']';
    seed.clear();
    seed += "[\"timer-outcome\",";
    append_json_text(seed, pulse);
    seed += ']';
}

void encode_job_seed(std::pmr::string &seed, std::string_view job_id, std::string_view owner_id,
                     std::string_view production_uid) {
    seed.clear();
    seed += "serakki:job-completion:v3:";
    seed += job_id;
    seed += ':';
    seed += owner_id;
    seed += ':';
    seed += production_uid;
}
} // namespace serakki
