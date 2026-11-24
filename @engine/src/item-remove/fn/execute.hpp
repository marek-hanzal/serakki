#pragma once

namespace serakki::item::reference {
    struct Reference;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item::remove {

    struct Result;

    /*
     * Retires an unheld Item in the active Space and its owned Inventory tree.
     * Records the root disappearance before the tree's retirement records.
     * The result names the root's captured state in the command's Records.
     * The caller owns the transaction and publication.
     */
    [[nodiscard]] Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Reference &item_reference
    );

} // namespace serakki::item::remove
