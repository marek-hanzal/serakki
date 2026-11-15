#include "engine_symbol/service/read_symbol.hpp"

#include <charconv>
#include <cmath>
#include <limits>
#include <stdexcept>

namespace serakki {
Symbol read_author_uid(const nlohmann::ordered_json &value) {
    constexpr auto maximum = std::numeric_limits<std::uint32_t>::max();
    std::uint64_t number = 0;
    if (value.is_number_unsigned()) {
        number = value.get<std::uint64_t>();
    } else if (value.is_number_integer() && value.get<std::int64_t>() > 0) {
        number = static_cast<std::uint64_t>(value.get<std::int64_t>());
    } else if (value.is_number_float()) {
        const auto raw = value.get<double>();
        if (!std::isfinite(raw) || raw < 1 || raw > maximum || std::floor(raw) != raw)
            throw std::invalid_argument("Author UID is outside the u32 range.");
        number = static_cast<std::uint64_t>(raw);
    }
    if (number == 0 || number > maximum)
        throw std::invalid_argument("Author UID is outside the u32 range.");
    return {static_cast<std::uint32_t>(number)};
}

Symbol read_author_key(std::string_view key) {
    if (key.empty() || key.front() == '0')
        throw std::invalid_argument("Author UID record key is not canonical decimal.");
    std::uint32_t number = 0;
    const auto parsed = std::from_chars(key.data(), key.data() + key.size(), number);
    if (parsed.ec != std::errc{} || parsed.ptr != key.data() + key.size() || number == 0)
        throw std::invalid_argument("Author UID record key is not canonical decimal.");
    return {number};
}
} // namespace serakki
