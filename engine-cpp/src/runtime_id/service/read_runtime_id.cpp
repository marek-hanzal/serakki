#include "runtime_id/service/read_runtime_id.hpp"
#include <charconv>
#include <cmath>
#include <stdexcept>
namespace serakki {
RuntimeId read_runtime_id(const nlohmann::ordered_json &value, bool zero) {
    if (!value.is_number())
        throw std::invalid_argument("Runtime ID must be a safe integer.");
    const auto number = value.get<double>();
    if (!std::isfinite(number) || number < (zero ? 0.0 : 1.0) ||
        number > static_cast<double>(max_runtime_id) || std::floor(number) != number)
        throw std::invalid_argument("Runtime ID is outside its safe integer range.");
    return static_cast<RuntimeId>(number);
}
RuntimeId read_runtime_key(std::string_view key) {
    if (key.empty() || key.front() == '0')
        throw std::invalid_argument(
            "Runtime record key must be a canonical positive safe integer.");
    RuntimeId result = 0;
    const auto parsed = std::from_chars(key.data(), key.data() + key.size(), result);
    if (parsed.ec != std::errc{} || parsed.ptr != key.data() + key.size() || !result ||
        result > max_runtime_id)
        throw std::invalid_argument(
            "Runtime record key must be a canonical positive safe integer.");
    return result;
}
} // namespace serakki
