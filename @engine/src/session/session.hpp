#pragma once

#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"
#include "identity/schema/identity.hpp"
#include "condition/schema/scratch.hpp"
#include "command-result/schema/result.hpp"
#include "config/config.hpp"
#include "error/failure.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "outcome/schema/scratch.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
#include "production-input/schema/scratch.hpp"
#include "presentation/schema/scratch.hpp"
#include "presentation/schema/state.hpp"
#include "simulation/schema/scratch.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "command-result/schema/job.hpp"
#include "command-result/schema/terminal.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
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

namespace serakki::checkpoint {
struct Checkpoint;
}

namespace neon {

class Session {
  public:
    static std::unique_ptr<Session> create(std::string_view bytes);

    void execute_command(std::string_view bytes);
    void write_command_reply(serakki::skb3::Writer &w) const;
    void handle_query(std::string_view bytes, serakki::skb3::Writer &w);
    void handle_control(std::string_view bytes, serakki::skb3::Writer &w);
    void inspect(serakki::skb3::Writer &writer) const;

  private:
    // Wire-framing/primitive violation inside command decoding escapes into out-of-band InvalidMessage.
    struct WireInvalidMessage {};

    Session(
        std::unique_ptr<Config> cfg,
        serakki::random::RandomService::Words rnd,
        serakki::identity::Identity cursor,
        std::uint64_t seq,
        bool simple_mode
    );
    Session(
        std::unique_ptr<Config> cfg,
        const serakki::checkpoint::Checkpoint &checkpoint,
        bool simple_mode
    );

    static void require_wire_complete(const serakki::skb3::Reader &r);

    serakki::command::result::CommandResult dispatch_command(
        serakki::skb3::command::Operation op, serakki::skb3::Reader &r, serakki::random::RandomService &candidate_rng
    );
    serakki::command::result::CommandResult dispatch_ui_command(
        serakki::skb3::command::Operation op, serakki::skb3::Reader &r, serakki::random::RandomService &candidate_rng
    );

    serakki::command::result::TerminalResult retire_item(serakki::slot::Slot item_slot);
    serakki::command::result::JobSnapshot start_line(serakki::slot::Slot owner_slot, DefIdx recipe_idx, bool require_visible = false);
    void cancel_job(serakki::slot::Slot job_slot);
    void cleanup_interaction(std::uint64_t id);
    void project_records(serakki::identity::Identity original_current);


    std::unique_ptr<Config> cfg_;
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

    serakki::random::RandomService rng_;
    std::uint64_t seq_ = 0;
    bool simple_mode_ = false;
    bool cand_simple_mode_ = false;

    serakki::record::Records records_;
    std::vector<std::uint32_t> published_;
    std::vector<std::uint64_t> settled_jobs_bits_;
    std::vector<std::size_t> settled_jobs_dirty_;
    serakki::identity::Identity cmd_base_cursor_ = 0;
    std::uint64_t last_op_ = 0;
    serakki::command::result::CommandResult result_{};
    std::optional<Failure> failure_;
    /* Gesture ID to retire during cleanup once the command has settled. */
    std::optional<std::uint64_t> interaction_to_retire_;

    /* Tentative gesture and hold that become visible together after commit. */
    std::optional<serakki::interaction::view::View> interaction_to_start_;
};

} // namespace neon
