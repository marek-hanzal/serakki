#pragma once

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::group {

    struct Catalog;
    struct Membership;

    /*
     * Claims project Group UIDs and assigns membership bits in authored order.
     * Construct rejects a catalog that cannot fit in the membership mask.
     */
    [[nodiscard]] Catalog compile(skb3::value::Value authored, serakki::config::Builder &builder);

    /*
     * Resolves one Item's Group UIDs against the admitted project catalog.
     * Each UID must resolve and occur once within this Item's membership.
     */
    [[nodiscard]] Membership compile(skb3::value::Value authored, const Catalog &catalog);

} // namespace serakki::group
