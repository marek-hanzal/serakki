#include "skb3-writer/fn/write.hpp"

#include "skb3-writer/fn/buffer.hpp"

#include <cstring>
#include <string_view>

namespace serakki::skb3::writer {

    void text(Writer &output, std::string_view value) {
        varint(output, value.size());
        if (!value.empty()) {
            std::memcpy(allocate(output, value.size()), value.data(), value.size());
        }
    }

} // namespace serakki::skb3::writer
