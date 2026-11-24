#include "uid/fn/read.hpp"

#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"

#include <charconv>
#include <limits>
#include <optional>
#include <string>
#include <system_error>

namespace serakki::uid {

    namespace value = skb3::value;

    Uid read(skb3::value::Value authored) {
        if (!value::is_integer(authored)) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, "Expected u32 UID.");
        }
        const auto value = value::integer(authored);
        if (value < 1 || value > std::numeric_limits<Uid>::max()) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, "Author UID out of range.");
        }
        return static_cast<Uid>(value);
    }

    Uid read(std::string_view key) {
        Uid uid = 0;
        const auto [end, error] = std::from_chars(key.data(), key.data() + key.size(), uid);
        if (key.empty() || key.front() == '0' || error != std::errc{} || end != key.data() + key.size() || uid == 0) {
            throw error::make(
                serakki::error::WireErrorCode::invalid_message,
                "Record UID key is not canonical decimal."
            );
        }
        return uid;
    }

    Uid read(skb3::value::Value object, std::string_view field, bool null_ok) {
        const auto value = value::find(object, field);
        if (!value || (null_ok && value::is_null(*value))) {
            return 0;
        }
        return read(*value);
    }

} // namespace serakki::uid
