#pragma once

#include "receipt/schema/receipt.hpp"
#include <array>
#include <cstddef>
#include <exception>
#include <limits>
#include <memory>
#include <new>
#include <stdexcept>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki {
    // Command-local stable storage. Growth moves only block pointers; unused payloads
    // are never constructed. Clearing a command retains its high-water capacity.
    //
    // One command owns one arena; nested scopes mark and roll back suffixes. A producer
    // that needs a preceding event reserves its prefix slot before nested work;
    // reservations are not gameplay identities. An Item ID at or below the
    // command-start cursor proves initial membership for exact live writers only, so
    // publication needs no ID-index before-read; final Item, Job and placement
    // eligibility reads current exact indexes.
    class ReceiptArena {
        template <typename T, std::size_t N> class Blocks {
            union Slot {
                Slot() noexcept {
                }

                ~Slot() noexcept {
                }

                T value;
            };

            struct Block {
                Block() noexcept {
                }

                std::array<Slot, N> slots;
            };

          public:
            ~Blocks() {
                truncate(0);
            }

            Blocks() = default;
            Blocks(const Blocks &) = delete;
            Blocks &operator=(const Blocks &) = delete;

            [[nodiscard]] std::size_t size() const noexcept {
                return size_;
            }

            template <typename... Args> std::uint32_t append(Args &&...args) {
                if (size_ >= std::numeric_limits<std::uint32_t>::max())
                    throw std::bad_alloc();
                if (size_ / N == blocks_.size())
                    blocks_.push_back(std::make_unique<Block>());
                auto *target = std::addressof(blocks_[size_ / N]->slots[size_ % N].value);
                std::construct_at(target, std::forward<Args>(args)...);
                return static_cast<std::uint32_t>(size_++);
            }

            [[nodiscard]] T &at(std::size_t index) {
                if (index >= size_)
                    throw std::out_of_range("Receipt position is not live.");
                return *std::launder(std::addressof(blocks_[index / N]->slots[index % N].value));
            }

            [[nodiscard]] const T &at(std::size_t index) const {
                if (index >= size_)
                    throw std::out_of_range("Receipt position is not live.");
                return *std::launder(std::addressof(blocks_[index / N]->slots[index % N].value));
            }

            void truncate(std::size_t size) noexcept {
                if (size > size_)
                    std::terminate();
                while (size_ > size) {
                    --size_;
                    std::destroy_at(
                        std::launder(std::addressof(blocks_[size_ / N]->slots[size_ % N].value))
                    );
                }
            }

          private:
            std::vector<std::unique_ptr<Block>> blocks_;
            std::size_t size_ = 0;
        };

      public:
        struct Mark {
            std::size_t receipts = 0, captures = 0, work_starts = 0;
        };

        [[nodiscard]] Mark mark() const noexcept {
            return {receipts_.size(), captures_.size(), work_starts_};
        }

        [[nodiscard]] std::size_t size() const noexcept {
            return receipts_.size();
        }

        [[nodiscard]] bool has_work_starts() const noexcept {
            return work_starts_ != 0;
        }

        [[nodiscard]] const Receipt &at(std::size_t index) const {
            return receipts_.at(index);
        }

        [[nodiscard]] const CapturedItem &capture(std::size_t index) const {
            return captures_.at(index);
        }

        template <typename T, typename... Args> std::uint32_t append(Args &&...args) {
            const auto index = receipts_.append(std::in_place_type<T>, std::forward<Args>(args)...);
            if constexpr (std::is_same_v<T, WorkRecord>)
                work_starts_ +=
                    std::get<WorkRecord>(receipts_.at(index)).event == WorkEvent::admitted;
            return index;
        }

        [[nodiscard]] std::uint32_t reserve() {
            return receipts_.append(std::in_place_type<std::monostate>);
        }

        template <typename T, typename... Args> void fill(std::uint32_t index, Args &&...args) {
            auto &position = receipts_.at(index);
            if (!std::holds_alternative<std::monostate>(position))
                throw std::logic_error("Receipt prefix was already filled.");
            position.emplace<T>(std::forward<Args>(args)...);
            if constexpr (std::is_same_v<T, WorkRecord>)
                work_starts_ += std::get<WorkRecord>(position).event == WorkEvent::admitted;
        }

        [[nodiscard]] std::uint32_t capture(CapturedItem &&item) {
            return captures_.append(std::move(item));
        }

        void truncate(Mark mark) noexcept {
            receipts_.truncate(mark.receipts);
            captures_.truncate(mark.captures);
            work_starts_ = mark.work_starts;
        }

        void clear() noexcept {
            truncate({});
        }

      private:
        Blocks<Receipt, 64> receipts_;
        Blocks<CapturedItem, 16> captures_;
        std::size_t work_starts_ = 0;
    };
} // namespace serakki
