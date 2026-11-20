#pragma once

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <span>
#include <type_traits>

namespace neon {

// Minimal inline-storage vector for trivially copyable small payloads (counters, timer deadlines).
// Eliminates per-item heap allocations and pointer chasing for the 99% <= N case.
template <typename T, std::uint32_t N>
class SmallVec {
    static_assert(std::is_trivially_copyable_v<T>);
    static_assert(N >= 1);

  public:
    SmallVec() noexcept = default;

    ~SmallVec() {
        if (is_heap()) delete[] storage_.heap;
    }

    SmallVec(const SmallVec &other) { copy_from(other.data(), other.size_); }

    SmallVec(SmallVec &&other) noexcept { move_from(other); }

    SmallVec &operator=(const SmallVec &other) {
        if (this == &other) return *this;
        assign(other.data(), other.size_);
        return *this;
    }

    SmallVec &operator=(SmallVec &&other) noexcept {
        if (this == &other) return *this;
        if (is_heap()) delete[] storage_.heap;
        size_ = 0;
        cap_ = N;
        move_from(other);
        return *this;
    }

    [[nodiscard]] bool empty() const noexcept { return size_ == 0; }
    [[nodiscard]] std::uint32_t size() const noexcept { return size_; }
    [[nodiscard]] T *data() noexcept { return is_heap() ? storage_.heap : storage_.inl; }
    [[nodiscard]] const T *data() const noexcept { return is_heap() ? storage_.heap : storage_.inl; }

    [[nodiscard]] T &operator[](std::size_t i) noexcept { return data()[i]; }
    [[nodiscard]] const T &operator[](std::size_t i) const noexcept { return data()[i]; }

    [[nodiscard]] T *begin() noexcept { return data(); }
    [[nodiscard]] T *end() noexcept { return data() + size_; }
    [[nodiscard]] const T *begin() const noexcept { return data(); }
    [[nodiscard]] const T *end() const noexcept { return data() + size_; }

    operator std::span<const T>() const noexcept { return {data(), size_}; }

    void clear() noexcept { size_ = 0; }

    void reserve(std::uint32_t new_cap) {
        if (new_cap <= cap_) return;
        std::uint32_t target = cap_ * 2;
        if (target < new_cap) target = new_cap;
        T *buf = new T[target];
        if (size_ > 0) std::memcpy(buf, data(), static_cast<std::size_t>(size_) * sizeof(T));
        if (is_heap()) delete[] storage_.heap;
        storage_.heap = buf;
        cap_ = target;
    }

    void resize(std::uint32_t n, T fill = T{}) {
        if (n > cap_) reserve(n);
        T *p = data();
        for (std::uint32_t i = size_; i < n; ++i) p[i] = fill;
        size_ = n;
    }

    void push_back(const T &v) {
        if (size_ == cap_) reserve(cap_ * 2);
        data()[size_++] = v;
    }

    void insert_at(std::uint32_t pos, const T &v) {
        if (size_ == cap_) reserve(cap_ * 2);
        T *p = data();
        if (pos < size_) {
            std::memmove(p + pos + 1, p + pos, static_cast<std::size_t>(size_ - pos) * sizeof(T));
        }
        p[pos] = v;
        ++size_;
    }

    void erase_at(std::uint32_t pos) noexcept {
        T *p = data();
        if (pos + 1 < size_) {
            std::memmove(p + pos, p + pos + 1, static_cast<std::size_t>(size_ - pos - 1) * sizeof(T));
        }
        --size_;
    }

    void assign(const T *src, std::uint32_t n) {
        if (n > cap_) reserve(n);
        if (n > 0) std::memcpy(data(), src, static_cast<std::size_t>(n) * sizeof(T));
        size_ = n;
    }

  private:
    [[nodiscard]] bool is_heap() const noexcept { return cap_ > N; }

    void copy_from(const T *src, std::uint32_t n) {
        if (n > N) {
            storage_.heap = new T[n];
            cap_ = n;
        }
        if (n > 0) std::memcpy(data(), src, static_cast<std::size_t>(n) * sizeof(T));
        size_ = n;
    }

    void move_from(SmallVec &other) noexcept {
        if (other.is_heap()) {
            storage_.heap = other.storage_.heap;
            size_ = other.size_;
            cap_ = other.cap_;
            other.size_ = 0;
            other.cap_ = N;
        } else {
            if (other.size_ > 0) {
                std::memcpy(storage_.inl, other.storage_.inl, static_cast<std::size_t>(other.size_) * sizeof(T));
            }
            size_ = other.size_;
            cap_ = N;
            other.size_ = 0;
        }
    }

    std::uint32_t size_ = 0;
    std::uint32_t cap_ = N;
    union Storage {
        T inl[N];
        T *heap;
        Storage() noexcept {}
    } storage_{};
};

} // namespace neon
