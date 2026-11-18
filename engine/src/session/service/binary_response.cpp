#include "session/service/engine.hpp"
#include "wire/service/binary_reply.hpp"

namespace serakki {
    void Engine::append_binary_response(BinaryReplyWriter &output,
                                        std::optional<double> core_ms) const {
        output.reply(sequence_,
                     issuer_.cursor(),
                     published_,
                     receipts_,
                     world_.read(),
                     result_,
                     failure_ ? &*failure_ : nullptr,
                     core_ms);
    }
} // namespace serakki
