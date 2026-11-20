#include "apply/fn/retire.hpp"

#include "checkpoint/fn/world_image.hpp"

#include <algorithm>
#include <deque>

namespace serakki::inline next {
    namespace {
        // Captures and retires one Item with its Job; returns its order key.
        std::uint64_t retire_one(World &world, std::uint32_t row, Retired &retired) {
            const auto read = world.read();
            const auto &config = read.config();
            retired.items.push_back(capture_item(read, row, true));
            const auto key = read.item_order_key(row);
            if (const auto job = read.item_job(row); job != 0) {
                const auto job_row = read.job_row(job);
                const auto core = read.item_core(row);
                retired.jobs.push_back({job, read.space(core.space).id, core.id, config.items()[core.definition].uid,
                                        read.job_core(job_row).production});
                world.erase_job(job_row);
            }
            world.retire_item(row);
            return key;
        }

        void retire_room(World &world, std::uint32_t room, Retired &retired) {
            const auto read = world.read();
            const auto id = read.space(room).id;
            auto places = read.places();
            if (places.previous == id)
                places.previous = 0;
            if (places.current == id) {
                retired.evacuated_from = id;
                places.current = read.root_space(read.config().startup().current_space_uid);
                retired.evacuated_to = places.current;
            }
            world.update_places(places);
            world.retire_space(room);
        }
    } // namespace

    void retire_tree(World &world, std::uint32_t root, Retired &retired, Descendants *descendants) {
        std::deque<std::uint32_t> rooms;
        for (const auto room : world.read().owned_spaces(root))
            rooms.push_back(room);
        retire_one(world, root, retired);
        Descendants own;
        auto &found = descendants ? *descendants : own;
        std::vector<std::uint32_t> board;
        while (!rooms.empty()) {
            const auto room = rooms.front();
            rooms.pop_front();
            for (world.read().board(room, board); !board.empty(); world.read().board(room, board)) {
                const auto item = board.front();
                for (const auto owned : world.read().owned_spaces(item))
                    rooms.push_back(owned);
                const auto key = retire_one(world, item, retired);
                found.emplace_back(key, std::move(retired.items.back()));
                retired.items.pop_back();
            }
            retire_room(world, room, retired);
        }
        if (!descendants) {
            std::ranges::sort(own, {}, &Descendants::value_type::first);
            for (auto &[key, item] : own)
                retired.items.push_back(std::move(item));
        }
    }

    std::size_t append_retired(ReceiptLog &receipts, const Retired &retired, Identity job_owner, Uid destroyed) {
        for (const auto &job : retired.jobs)
            if (job.owner == job_owner && job_owner != 0)
                receipts.append({JobAborted{job.space, job.job, job.owner, job.item_uid, job.production_uid,
                                            JobAbortReason::owner_removed}});
        if (retired.evacuated_from != 0)
            receipts.append({CurrentSpaceChanged{retired.evacuated_from, retired.evacuated_to,
                                                 destroyed == 0 ? std::nullopt : std::optional{destroyed}},
                             0, true, true});
        std::size_t root = receipts.mark();
        for (const auto &item : retired.items)
            receipts.append({ItemRemoved{item}});
        return root;
    }
} // namespace serakki::inline next
