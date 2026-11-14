#include "production_job/service/cancel_job.hpp"

namespace serakki {
std::expected<bool, OutcomeFailure> cancel_job(RuntimeDraft &draft, const IdentityText &owner_id,
                                               const IdentityText &job_id) {
    for (std::size_t index = 0; index < draft.state.jobs.size(); ++index) {
        const auto job = draft.state.jobs.at(index);
        if (job.id != job_id || job.owner_item_id != owner_id)
            continue;
        const auto handle = draft.state.find_item(owner_id);
        if (!handle)
            throw std::logic_error("A canonical paid Job lost its live owner");
        const auto owner = draft.state.item(*handle);
        if (auto available = check_available(owner); !available)
            return std::unexpected{std::move(available.error())};
        draft.state.jobs.erase_at(index);
        draft.touch();
        draft.facts.emplace_back(GameEvent{
            JobAborted{{owner.space, job.id, owner.id, owner.item_uid, job.production_uid},
                       JobAbortReason::player_cancelled}});
        return true;
    }
    return false;
}
} // namespace serakki
