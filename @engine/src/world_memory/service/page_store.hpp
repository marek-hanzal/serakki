#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory>
#include <memory_resource>
#include <stdexcept>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki {
    using PageKey = std::uint32_t;
    class ReadFence;
    class UndoScope;
    template <typename T, std::size_t PageRows = 64> class Column;

    // One sequential World's page ownership. Column directories and metadata remain
    // stable while their pointer vectors grow; no observation copies those vectors.
    //
    // A guard (ReadFence or UndoScope) owns a reusable lane with one Saved table indexed
    // by PageKey; its first write to a page retains the before-image. Reopening a lane
    // is O(1); a new maximum nesting depth initializes O(P) entries and page birth
    // extends every retained lane, so Saved storage is O(P x L) by design. Closing and
    // rollback visit only touched pages and allocate nothing. A page visible to a live
    // fence or savepoint keeps its old value and acquires a new version. Every active
    // ancestor guard captures its own before-image, so child commit performs no journal
    // merge. Reclamation follows reader and journal ownership and never sweeps the
    // World per operation.
    class PageStore {
      public:
        struct Diagnostics {
            std::size_t current_pages = 0;
            std::size_t live_pages = 0;
            std::size_t peak_live_pages = 0;
            std::uint64_t page_clones = 0;
            std::uint64_t allocation_requests = 0;
            std::size_t active_guards = 0;
            std::size_t guard_lanes = 0;
            std::size_t page_keys = 0;
        };

        explicit PageStore(std::pmr::memory_resource *upstream = std::pmr::get_default_resource());
        ~PageStore();
        PageStore(const PageStore &) = delete;
        PageStore &operator=(const PageStore &) = delete;
        PageStore(PageStore &&) = delete;
        PageStore &operator=(PageStore &&) = delete;
        [[nodiscard]] Diagnostics diagnostics() const noexcept;

      private:
        static constexpr auto missing_key = std::numeric_limits<std::uint32_t>::max();

        struct Page {
            std::size_t references = 1;
        };

        struct PageOps {
            Page *(*create)(std::pmr::memory_resource &, const Page *);
            void (*destroy)(std::pmr::memory_resource &, Page *) noexcept;
        };

        struct Directory {
            Directory(std::pmr::memory_resource *memory, PageOps operations)
                : ops(operations), current(memory), keys(memory) {
            }

            PageOps ops;
            std::pmr::vector<Page *> current;
            std::pmr::vector<PageKey> keys;
        };

        struct Saved {
            std::uint64_t generation = 0;
            Page *page = nullptr;
        };

        struct Metadata {
            Metadata(Directory *source, std::size_t page_index)
                : directory(source), index(page_index) {
            }

            Directory *directory;
            std::size_t index;
            std::uint64_t prepared_stamp = 0;
        };
        struct GuardLane;

        struct GuardKey {
            GuardLane *lane = nullptr;
            std::uint64_t generation = 0;
        };

        struct GuardLane {
            explicit GuardLane(std::pmr::memory_resource *memory) : saved(memory), touched(memory) {
            }

            std::uint64_t generation = 0;
            GuardLane *next_free = nullptr;
            bool active = false;
            bool undo = false;
            // Every published PageKey is addressable even in free lanes. Only page
            // birth grows these tables; reopening a lane never scans the World.
            std::pmr::vector<Saved> saved;
            std::pmr::vector<PageKey> touched;
        };

        class Resource final : public std::pmr::memory_resource {
          public:
            explicit Resource(std::pmr::memory_resource *upstream) noexcept : upstream_(upstream) {
            }

            [[nodiscard]] std::uint64_t requests() const noexcept {
                return requests_;
            }

          private:
            void *do_allocate(std::size_t bytes, std::size_t alignment) override;
            void do_deallocate(void *memory, std::size_t bytes, std::size_t alignment) override;
            bool do_is_equal(const std::pmr::memory_resource &other) const noexcept override;
            std::pmr::memory_resource *upstream_;
            std::uint64_t requests_ = 0;
        };

        [[nodiscard]] Directory *create_directory(PageOps operations);
        [[nodiscard]] PageKey ensure_page(Directory &directory, std::size_t page_index);
        [[nodiscard]] Page *prepare_page(PageKey key);
        [[nodiscard]] const Page *
        observed_page(const Directory &directory, std::size_t page_index, GuardKey guard) const;
        [[nodiscard]] GuardKey open_guard(bool undo);
        void close_guard(GuardKey guard, bool restore) noexcept;
        void release_page(Page *page, const Directory &directory) noexcept;
        void check_guard(GuardKey guard) const;

        std::pmr::unsynchronized_pool_resource pool_;
        Resource resource_;
        std::pmr::vector<Directory *> directories_;
        std::pmr::vector<Metadata *> pages_;
        std::pmr::vector<GuardLane *> lanes_;
        std::pmr::vector<GuardLane *> active_;
        GuardLane *first_free_ = nullptr;
        std::uint64_t open_stamp_ = 0;
        std::size_t current_pages_ = 0;
        std::size_t live_pages_ = 0;
        std::size_t peak_live_pages_ = 0;
        std::uint64_t page_clones_ = 0;

        template <typename T, std::size_t PageRows> friend class Column;
        friend class ReadFence;
        friend class UndoScope;
    };

    // Guards close in reverse opening order. A fence cannot escape its enclosing
    // undo scope; returned row references stay inside the current semantic writer.
    class ReadFence {
      public:
        explicit ReadFence(PageStore &store) : store_(&store), key_(store.open_guard(false)) {
        }

        ~ReadFence() {
            store_->close_guard(key_, false);
        }

        ReadFence(const ReadFence &) = delete;
        ReadFence &operator=(const ReadFence &) = delete;
        ReadFence(ReadFence &&) = delete;
        ReadFence &operator=(ReadFence &&) = delete;

      private:
        PageStore *store_;
        PageStore::GuardKey key_;
        template <typename T, std::size_t PageRows> friend class Column;
    };

    class UndoScope {
      public:
        explicit UndoScope(PageStore &store) : store_(&store), key_(store.open_guard(true)) {
        }

        ~UndoScope() {
            rollback();
        }

        UndoScope(const UndoScope &) = delete;
        UndoScope &operator=(const UndoScope &) = delete;
        UndoScope(UndoScope &&) = delete;
        UndoScope &operator=(UndoScope &&) = delete;
        void commit() noexcept;
        void rollback() noexcept;

      private:
        PageStore *store_;
        PageStore::GuardKey key_;
        bool active_ = true;
        template <typename T, std::size_t PageRows> friend class Column;
    };

    // Physical capacity is private storage metadata. The WorldHeader owns logical
    // sizes and validates row addresses; lazy absent pages return the exact T{}.
    // Mutable rows never cross another write/acquire or a guard opening boundary.
    template <typename T, std::size_t PageRows> class Column {
        static_assert(PageRows > 0);
        static_assert(std::is_trivially_copyable_v<T>);

        struct TypedPage : PageStore::Page {
            TypedPage() : rows{} {
            }

            TypedPage(const TypedPage &other) noexcept : PageStore::Page(), rows(other.rows) {
            }

            std::array<T, PageRows> rows;
        };

      public:
        explicit Column(PageStore &store)
            : store_(&store), directory_(store.create_directory({create_page, destroy_page})) {
        }

        Column(const Column &) = delete;
        Column &operator=(const Column &) = delete;

        Column(Column &&other) noexcept
            : empty_(other.empty_), store_(std::exchange(other.store_, nullptr)),
              directory_(std::exchange(other.directory_, nullptr)) {
        }

        Column &operator=(Column &&) = delete;

        [[nodiscard]] const T &at(std::size_t index) const {
            check_owner();
            const auto page = index / PageRows;
            if (page >= directory_->current.size() || !directory_->current[page])
                return empty_;
            return static_cast<const TypedPage *>(directory_->current[page])
                ->rows[index % PageRows];
        }

        [[nodiscard]] const T &at(std::size_t index, const ReadFence &fence) const {
            check_owner();
            if (fence.store_ != store_)
                throw std::invalid_argument("A read fence belongs to another World");
            return observed(index, fence.key_);
        }

        [[nodiscard]] const T &before(std::size_t index, const UndoScope &scope) const {
            check_owner();
            if (scope.store_ != store_ || !scope.active_)
                throw std::invalid_argument("Before reads require this World's active undo scope");
            return observed(index, scope.key_);
        }

        [[nodiscard]] T &write(std::size_t index) {
            check_owner();
            const auto key = store_->ensure_page(*directory_, index / PageRows);
            auto *page = static_cast<TypedPage *>(store_->prepare_page(key));
            return page->rows[index % PageRows];
        }

        void prepare(std::size_t index) {
            static_cast<void>(write(index));
        }

      private:
        [[nodiscard]] const T &observed(std::size_t index, PageStore::GuardKey guard) const {
            const auto *page = store_->observed_page(*directory_, index / PageRows, guard);
            return page ? static_cast<const TypedPage *>(page)->rows[index % PageRows] : empty_;
        }

        void check_owner() const {
            if (!store_)
                throw std::logic_error("Cannot use a moved-from Column");
        }

        static PageStore::Page *
        create_page(std::pmr::memory_resource &memory, const PageStore::Page *source) {
            auto *storage = memory.allocate(sizeof(TypedPage), alignof(TypedPage));
            try {
                if (source)
                    return std::construct_at(
                        static_cast<TypedPage *>(storage),
                        *static_cast<const TypedPage *>(source)
                    );
                return std::construct_at(static_cast<TypedPage *>(storage));
            } catch (...) {
                memory.deallocate(storage, sizeof(TypedPage), alignof(TypedPage));
                throw;
            }
        }

        static void
        destroy_page(std::pmr::memory_resource &memory, PageStore::Page *page) noexcept {
            auto *typed = static_cast<TypedPage *>(page);
            std::destroy_at(typed);
            memory.deallocate(typed, sizeof(TypedPage), alignof(TypedPage));
        }

        T empty_{};
        PageStore *store_;
        PageStore::Directory *directory_;
    };
} // namespace serakki
