#include "skb3-value/fn/unsigned_integer.hpp"

#include "error/failure.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"

#include <string>

namespace serakki::skb3::value {

std::uint64_t unsigned_integer(Value authored) {
    if (!is_integer(authored)) {
        throw neon::Failure(neon::WireErrorCode::invalid_message, "Expected safe integer.");
    }
    const auto value = integer(authored);
    if (value < 0) {
        throw neon::Failure(neon::WireErrorCode::invalid_message, "Safe integer out of range.");
    }
    return static_cast<std::uint64_t>(value);
}

}
