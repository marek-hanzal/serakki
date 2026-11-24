#include "uid/fn/read.hpp"

#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"

#include <limits>
#include <string>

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

    Uid read_optional(skb3::value::Value authored, bool null_ok) {
        if (value::is_absent(authored) || (null_ok && value::is_null(authored))) {
            return 0;
        }
        return read(authored);
    }

} // namespace serakki::uid
