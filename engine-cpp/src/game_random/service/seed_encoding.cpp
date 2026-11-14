#include "game_random/service/seed_encoding.hpp"

#include <array>
#include <charconv>
#include <stdexcept>

namespace serakki {
namespace {
void quoted(std::pmr::string &output, std::string_view text) {
    static constexpr std::string_view digits = "0123456789abcdef";
    output += '"';
    for (const auto character : text) {
        switch (character) {
        case '"':
            output += "\\\"";
            break;
        case '\\':
            output += "\\\\";
            break;
        case '\b':
            output += "\\b";
            break;
        case '\f':
            output += "\\f";
            break;
        case '\n':
            output += "\\n";
            break;
        case '\r':
            output += "\\r";
            break;
        case '\t':
            output += "\\t";
            break;
        default: {
            const auto byte = static_cast<unsigned char>(character);
            if (byte < 0x20U) {
                output += "\\u00";
                output += digits[byte >> 4U];
                output += digits[byte & 15U];
            } else
                output += character;
            break;
        }
        }
    }
    output += '"';
}
} // namespace

void encode_interval_seed(std::pmr::string &seed, std::pmr::string &pulse, std::string_view item_id,
                          std::string_view item_uid, std::string_view interval_uid,
                          std::uint64_t ordinal) {
    pulse.clear();
    pulse += "[\"item-interval\",";
    quoted(pulse, item_id);
    pulse += ',';
    quoted(pulse, item_uid);
    pulse += ',';
    quoted(pulse, interval_uid);
    pulse += ',';
    std::array<char, 20> number{};
    const auto encoded = std::to_chars(number.data(), number.data() + number.size(), ordinal);
    if (encoded.ec != std::errc{})
        throw std::logic_error("An Interval ordinal did not fit its seed buffer");
    pulse.append(number.data(), static_cast<std::size_t>(encoded.ptr - number.data()));
    pulse += ']';
    seed.clear();
    seed += "[\"timer-outcome\",";
    quoted(seed, pulse);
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
