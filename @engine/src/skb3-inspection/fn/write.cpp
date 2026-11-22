#include "skb3-inspection/fn/write.hpp"

#include "skb3/service/writer.hpp"
#include "skb3-failure/fn/write.hpp"
#include "skb3-message/schema/kind.hpp"

#include <string_view>

namespace serakki::skb3::inspection {

void write(Writer &writer, const neon::Failure *failure) {
    writer.begin(message::Kind::inspection);
    writer.text("engine");
    writer.bool_val(failure == nullptr);
    writer.bool_val(failure != nullptr);
    if (failure) serakki::skb3::failure::write(writer, *failure);
}

}
