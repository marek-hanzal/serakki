#pragma once

#include "interaction/schema/state.hpp"
#include "identity/schema/identity.hpp"
#include "condition/schema/scratch.hpp"
#include "command-result/schema/result.hpp"
#include "config/schema/config.hpp"
#include "random/schema/state.hpp"
#include "outcome/schema/scratch.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
#include "production-input/schema/scratch.hpp"
#include "presentation/schema/scratch.hpp"
#include "presentation/schema/state.hpp"
#include "simulation/schema/scratch.hpp"
#include "record/schema/scratch.hpp"
#include "record/schema/records.hpp"
#include "runtime/service/runtime.hpp"
#include "session/fn/create.hpp" // IWYU pragma: keep

#include <cstdint>
#include <memory>
#include <string_view>
#include <vector>

namespace serakki {
namespace skb3 {
namespace command {
enum class Operation : std::uint32_t;
}  // namespace command
}  // namespace skb3
}  // namespace serakki

namespace serakki::skb3 {
struct Reader;
struct Writer;
}

namespace serakki::session {
struct Draft;
}

namespace neon {

class Session {
  public:
    /*
     * Settles one SKB3 command, then writes its reply once the transaction
     * and any gesture cleanup have finished. The caller owns the writer.
     */
    void command(std::string_view bytes, serakki::skb3::Writer &writer);
    void handle_query(std::string_view bytes, serakki::skb3::Writer &w);
    void handle_control(std::string_view bytes, serakki::skb3::Writer &w);
    void inspect(serakki::skb3::Writer &writer) const;

  private:
    friend std::unique_ptr<Session> serakki::session::create(std::string_view bytes);

    // Wire-framing/primitive violation inside command decoding escapes into out-of-band InvalidMessage.
    struct WireInvalidMessage {};

    Session(
        std::unique_ptr<const serakki::config::Config> config,
        serakki::random::State::Words random_words,
        serakki::identity::Identity identity_cursor,
        std::uint64_t sequence,
        bool simple_mode
    );

    static void require_wire_complete(const serakki::skb3::Reader &r);

    serakki::command::result::CommandResult dispatch_command(
        serakki::skb3::command::Operation op, serakki::skb3::Reader &r, serakki::session::Draft &draft
    );
    serakki::command::result::CommandResult dispatch_ui_command(
        serakki::skb3::command::Operation op, serakki::skb3::Reader &r, serakki::session::Draft &draft
    );

    void cleanup_interaction(std::uint64_t id);

    /* Owns the compiled definitions borrowed by Runtime and its readers. */
    std::unique_ptr<const serakki::config::Config> config_;
    serakki::runtime::Runtime runtime_;
    serakki::condition::Scratch condition_scratch_;
    serakki::production::input::Scratch input_scratch_;
    serakki::outcome::plan::Scratch plan_scratch_;
    serakki::placement::Scratch placement_scratch_;
    serakki::outcome::Scratch outcome_scratch_;
    serakki::simulation::Scratch simulation_scratch_;
    serakki::presentation::State presentation_;
    serakki::presentation::Scratch presentation_scratch_;
    serakki::interaction::State interaction_;

    serakki::random::State random_;
    std::uint64_t seq_ = 0;
    bool simple_mode_ = false;

    serakki::record::Records records_;
    std::vector<std::uint32_t> published_;
    serakki::record::Scratch record_scratch_;
};

} // namespace neon
