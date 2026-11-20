#include "journal/service/journal.hpp"

namespace serakki::inline next {
    std::uint16_t Journal::attach(ColumnStorage &storage) {
        if (columns_.size() > UINT16_MAX)
            fatal("Journal column capacity exhausted.");
        columns_.push_back(&storage);
        return static_cast<std::uint16_t>(columns_.size() - 1);
    }

    void Journal::restore(const Record &entry) noexcept {
        const auto &storage = *columns_[entry.column];
        std::memcpy(storage.rows + std::size_t{entry.row} * entry.size, entry.old, entry.size);
    }

    void Journal::close(Mark mark) noexcept {
        SK_ASSERT(open_ != 0 && mark.position <= operation_.size());
        if (--open_ == 0)
            operation_.clear();
    }

    void Journal::rollback(Mark mark) noexcept {
        SK_ASSERT(open_ != 0 && mark.position <= operation_.size());
        for (auto index = operation_.size(); index-- > mark.position;)
            restore(operation_[index]);
        operation_.resize(mark.position);
        writes_ = mark.writes;
        ++rollbacks_;
        if (--open_ == 0)
            operation_.clear();
    }

    void Snapshot::fold() const {
        if (operation() && (epoch_ != journal_.rollbacks_ || scanned_ > journal_.operation_.size())) {
            overlay_.clear();
            scanned_ = mark_;
            epoch_ = journal_.rollbacks_;
        }
        const auto &records = *records_;
        for (; scanned_ < records.size(); ++scanned_)
            overlay_.try_emplace(key(records[scanned_].column, records[scanned_].row), scanned_);
    }

    void Journal::commit() noexcept {
        SK_ASSERT(open_ == 0);
        for (const auto &entry : command_)
            columns_[entry.column]->dirty[entry.row >> 6] = 0;
        command_.clear();
        writes_ = 0;
        ++settled_;
    }

    void Journal::abort() noexcept {
        SK_ASSERT(open_ == 0);
        for (auto index = command_.size(); index-- > 0;) {
            restore(command_[index]);
            columns_[command_[index].column]->dirty[command_[index].row >> 6] = 0;
        }
        command_.clear();
        writes_ = 0;
        ++settled_;
    }
} // namespace serakki::inline next
