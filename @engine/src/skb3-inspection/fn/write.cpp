#include "skb3-inspection/fn/write.hpp"

#include "error/fn/write.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-writer/fn/write.hpp"

#include <string_view>

namespace serakki::skb3::inspection {

    void write(Writer &writer, const serakki::error::Failure *failure) {
        writer::begin(writer, message::Kind::inspection);
        writer::text(writer, "engine");
        writer::boolean(writer, failure == nullptr);
        writer::boolean(writer, failure != nullptr);
        if (failure) {
            serakki::error::skb3::write(writer, *failure);
        }
    }

} // namespace serakki::skb3::inspection
