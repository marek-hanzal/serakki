#pragma once

#include <string_view>

namespace serakki::skb3::construct {

    struct Request;

    /*
     * Decodes Construct and admits its config and initial state in wire order.
     * A restore reads its checkpoint against that same compiled Config.
     */
    Request read(std::string_view bytes);

} // namespace serakki::skb3::construct
