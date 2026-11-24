#pragma once

namespace serakki::session {
    struct Session;
}

namespace serakki::item::hold {

    struct Hold;

    /*
     * Releases the hold only when the live Item still carries its token.
     * The return value tells the caller whether a write needs settlement.
     * The caller owns the transaction and publication.
     */
    [[nodiscard]] bool release(serakki::session::Session &session, Hold hold);

} // namespace serakki::item::hold
