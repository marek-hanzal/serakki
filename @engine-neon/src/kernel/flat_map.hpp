// long-file: 277 lines; open-addressing Fibonacci-hashed FlatMap and SpaceAddrMap kernel primitives.
#pragma once

#include <bit>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <type_traits>
#include <vector>

namespace neon {

// Open-addressing flat hash map with backward-shift deletion.
// Key == kEmptyKey (0 by default) is reserved as empty sentinel.
// Designed for dense uint64_t/uint32_t ID/UID lookups with zero node allocations.
template <typename K, typename V, K kEmptyKey = K{0}>
class FlatMap {
    static_assert(std::is_trivially_copyable_v<K> && std::is_trivially_copyable_v<V>);

  public:
    struct Entry {
        K key;
        V val;
    };

    FlatMap() = default;

    void reserve(std::size_t expected) {
        if (expected == 0) return;
        std::size_t cap = std::bit_ceil(expected * 2);
        if (cap < 16) cap = 16;
        if (cap > table_.size()) rehash(cap);
    }

    void clear() noexcept {
        if (size_ == 0) return;
        for (auto &e : table_) e.key = kEmptyKey;
        size_ = 0;
    }

    [[nodiscard]] std::size_t size() const noexcept { return size_; }
    [[nodiscard]] bool empty() const noexcept { return size_ == 0; }

    [[nodiscard]] V *find(K key) noexcept {
        if (table_.empty() || key == kEmptyKey) return nullptr;
        const std::size_t mask = table_.size() - 1;
        std::size_t idx = hash_key(key) & mask;
        for (;;) {
            auto &e = table_[idx];
            if (e.key == key) return &e.val;
            if (e.key == kEmptyKey) return nullptr;
            idx = (idx + 1) & mask;
        }
    }

    [[nodiscard]] const V *find(K key) const noexcept {
        return const_cast<FlatMap *>(this)->find(key);
    }

    [[nodiscard]] bool contains(K key) const noexcept { return find(key) != nullptr; }

    // Inserts or overwrites. Returns true if newly inserted.
    bool insert_or_assign(K key, V val) {
        if ((size_ + 1) * 10 >= table_.size() * 7) {
            rehash(table_.empty() ? 16 : table_.size() * 2);
        }
        const std::size_t mask = table_.size() - 1;
        std::size_t idx = hash_key(key) & mask;
        for (;;) {
            auto &e = table_[idx];
            if (e.key == kEmptyKey) {
                e.key = key;
                e.val = val;
                ++size_;
                return true;
            }
            if (e.key == key) {
                e.val = val;
                return false;
            }
            idx = (idx + 1) & mask;
        }
    }

    // Inserts only if absent. Returns true if inserted.
    bool try_emplace(K key, V val) {
        if ((size_ + 1) * 10 >= table_.size() * 7) {
            rehash(table_.empty() ? 16 : table_.size() * 2);
        }
        const std::size_t mask = table_.size() - 1;
        std::size_t idx = hash_key(key) & mask;
        for (;;) {
            auto &e = table_[idx];
            if (e.key == kEmptyKey) {
                e.key = key;
                e.val = val;
                ++size_;
                return true;
            }
            if (e.key == key) return false;
            idx = (idx + 1) & mask;
        }
    }

    // Backward-shift erase: keeps probe chains short with zero tombstones.
    bool erase(K key) noexcept {
        if (table_.empty() || key == kEmptyKey) return false;
        const std::size_t mask = table_.size() - 1;
        std::size_t idx = hash_key(key) & mask;
        for (;;) {
            auto &e = table_[idx];
            if (e.key == kEmptyKey) return false;
            if (e.key == key) break;
            idx = (idx + 1) & mask;
        }
        --size_;
        std::size_t hole = idx;
        std::size_t cur = (hole + 1) & mask;
        while (table_[cur].key != kEmptyKey) {
            const std::size_t ideal = hash_key(table_[cur].key) & mask;
            // Move cur to hole if hole lies cyclically between ideal and cur.
            if (((cur - ideal) & mask) >= ((cur - hole) & mask)) {
                table_[hole] = table_[cur];
                hole = cur;
            }
            cur = (cur + 1) & mask;
        }
        table_[hole].key = kEmptyKey;
        return true;
    }

    template <typename Fn>
    void for_each(Fn &&fn) const {
        for (const auto &e : table_) {
            if (e.key != kEmptyKey) fn(e.key, e.val);
        }
    }

  private:
    static std::size_t hash_key(K k) noexcept {
        std::uint64_t x = static_cast<std::uint64_t>(k);
        x ^= x >> 30;
        x *= 0xbf58476d1ce4e5b9ULL;
        x ^= x >> 27;
        x *= 0x94d049bb133111ebULL;
        x ^= x >> 31;
        return static_cast<std::size_t>(x);
    }

    void rehash(std::size_t new_cap) {
        std::vector<Entry> next(new_cap, Entry{kEmptyKey, V{}});
        const std::size_t mask = new_cap - 1;
        for (const auto &e : table_) {
            if (e.key == kEmptyKey) continue;
            std::size_t idx = hash_key(e.key) & mask;
            while (next[idx].key != kEmptyKey) idx = (idx + 1) & mask;
            next[idx] = e;
        }
        table_.swap(next);
    }

    std::vector<Entry> table_;
    std::size_t size_ = 0;
};

// Composite key map for (owner_id, creating_def_uid) -> space_slot.
struct SpaceAddrKey {
    std::uint64_t owner = 0;
    std::uint32_t creating_def = 0;
    friend constexpr bool operator==(SpaceAddrKey, SpaceAddrKey) noexcept = default;
};

class SpaceAddrMap {
  public:
    struct Entry {
        SpaceAddrKey key{};
        std::uint32_t val = 0;
        bool occupied = false;
    };

    void clear() noexcept {
        for (auto &e : table_) e.occupied = false;
        size_ = 0;
    }

    void reserve(std::size_t expected) {
        if (expected == 0) return;
        std::size_t cap = std::bit_ceil(expected * 2);
        if (cap < 16) cap = 16;
        if (cap > table_.size()) rehash(cap);
    }

    [[nodiscard]] const std::uint32_t *find(SpaceAddrKey key) const noexcept {
        if (table_.empty()) return nullptr;
        const std::size_t mask = table_.size() - 1;
        std::size_t idx = hash(key) & mask;
        for (;;) {
            const auto &e = table_[idx];
            if (!e.occupied) return nullptr;
            if (e.key == key) return &e.val;
            idx = (idx + 1) & mask;
        }
    }

    bool insert_or_assign(SpaceAddrKey key, std::uint32_t val) {
        if ((size_ + 1) * 10 >= table_.size() * 7) {
            rehash(table_.empty() ? 16 : table_.size() * 2);
        }
        const std::size_t mask = table_.size() - 1;
        std::size_t idx = hash(key) & mask;
        for (;;) {
            auto &e = table_[idx];
            if (!e.occupied) {
                e = {key, val, true};
                ++size_;
                return true;
            }
            if (e.key == key) {
                e.val = val;
                return false;
            }
            idx = (idx + 1) & mask;
        }
    }

    bool erase(SpaceAddrKey key) noexcept {
        if (table_.empty()) return false;
        const std::size_t mask = table_.size() - 1;
        std::size_t idx = hash(key) & mask;
        for (;;) {
            if (!table_[idx].occupied) return false;
            if (table_[idx].key == key) break;
            idx = (idx + 1) & mask;
        }
        --size_;
        std::size_t hole = idx;
        std::size_t cur = (hole + 1) & mask;
        while (table_[cur].occupied) {
            const std::size_t ideal = hash(table_[cur].key) & mask;
            if (((cur - ideal) & mask) >= ((cur - hole) & mask)) {
                table_[hole] = table_[cur];
                hole = cur;
            }
            cur = (cur + 1) & mask;
        }
        table_[hole].occupied = false;
        return true;
    }

  private:
    static std::size_t hash(SpaceAddrKey k) noexcept {
        std::uint64_t x = k.owner ^ (static_cast<std::uint64_t>(k.creating_def) * 0x9e3779b97f4a7c15ULL);
        x ^= x >> 30;
        x *= 0xbf58476d1ce4e5b9ULL;
        x ^= x >> 27;
        x *= 0x94d049bb133111ebULL;
        x ^= x >> 31;
        return static_cast<std::size_t>(x);
    }

    void rehash(std::size_t new_cap) {
        std::vector<Entry> next(new_cap);
        const std::size_t mask = new_cap - 1;
        for (const auto &e : table_) {
            if (!e.occupied) continue;
            std::size_t idx = hash(e.key) & mask;
            while (next[idx].occupied) idx = (idx + 1) & mask;
            next[idx] = e;
        }
        table_.swap(next);
    }

    std::vector<Entry> table_;
    std::size_t size_ = 0;
};

} // namespace neon
