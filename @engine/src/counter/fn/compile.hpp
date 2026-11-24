#pragma once

#include "counter/schema/initial.hpp"

#include <vector>

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::counter {

    struct Catalog;

    /*
     * Claims the project Counter UIDs and assigns their indices in authored
     * order before Conditions, Initial Counters and Outcomes bind references.
     */
    [[nodiscard]] Catalog compile(skb3::value::Value authored, serakki::config::Builder &builder);

    /*
     * Compiles one Item's authored Counters against the Counter catalog.
     * The results have unique UIDs in ascending order, ready to copy into
     * the live Item when it spawns.
     */
    [[nodiscard]] std::vector<Initial> compile(skb3::value::Value authored, const Catalog &catalog);

} // namespace serakki::counter
