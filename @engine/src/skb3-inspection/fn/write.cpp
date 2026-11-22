#include "skb3-inspection/fn/write.hpp"

#include "skb3-failure/fn/write.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-writer/fn/write.hpp"

#include <string_view>

namespace serakki::skb3::inspection {

void write(Writer &writer, const neon::Failure *failure) {
    writer::begin(writer, message::Kind::inspection);
    writer::text(writer, "engine");
    writer::boolean(writer, failure == nullptr);
    writer::boolean(writer, failure != nullptr);
    if (failure) serakki::skb3::failure::write(writer, *failure);
}

}
