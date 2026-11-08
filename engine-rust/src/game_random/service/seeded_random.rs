// ISAAC seeded-stream compatibility follows the installed Effect Random implementation.
// Derived from copyright (c) 2025 Effectful Technologies Inc. (MIT),
// copyright (c) 2018 William P. "Mac" McMeans (BSD), and
// copyright (c) 2012 Yves-Marie K. Rinquin (MIT).
//
// Redistribution and use in source and binary forms, with or without modification, are
// permitted provided that the following conditions are met:
// 1. Redistributions of source code must retain the above copyright notice, this list of
//    conditions and the following disclaimer.
// 2. Redistributions in binary form must reproduce the above copyright notice, this list
//    of conditions and the following disclaimer in the documentation and/or other materials
//    provided with the distribution.
// 3. Neither the name of isaacCSPRNG nor the names of its contributors may be used to
//    endorse or promote products derived from this software without specific prior written
//    permission.
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY
// EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
// MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL
// THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
// SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT
// OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
// HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
// OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
// SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

use std::rc::Rc;

#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::wasm_bindgen;

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_name = String)]
    fn format_host_number(value: f64) -> String;
}

/// Gameplay randomness matches Effect.withSeed; identity entropy has its own external owner.
/// Clones share heap-owned state; the first draw detaches from every pinned predecessor.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SeededRandom {
    state: Rc<IsaacState>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct IsaacState {
    memory: [u32; 256],
    result: [u32; 256],
    accumulator: u32,
    last_result: u32,
    counter: u32,
    remaining: usize,
}

impl SeededRandom {
    pub fn new(seed: &str) -> Self {
        let mut shared = Rc::new(IsaacState {
            memory: [0; 256],
            result: [0; 256],
            accumulator: 0,
            last_result: 0,
            counter: 0,
            remaining: 256,
        });
        let state = Rc::get_mut(&mut shared).expect("A fresh RNG state has one owner");
        for (index, chunk) in seed.as_bytes().chunks(4).enumerate() {
            let mut bytes = [0; 4];
            bytes[..chunk.len()].copy_from_slice(chunk);
            let slot = index & 255;
            state.result[slot] = state.result[slot].wrapping_add(u32::from_le_bytes(bytes));
        }
        let mut words = [0x9e37_79b9; 8];
        for _ in 0..4 {
            mix(&mut words);
        }
        for offset in (0..256).step_by(8) {
            for (index, word) in words.iter_mut().enumerate() {
                *word = word.wrapping_add(state.result[offset + index]);
            }
            mix(&mut words);
            state.memory[offset..offset + 8].copy_from_slice(&words);
        }
        for offset in (0..256).step_by(8) {
            for (index, word) in words.iter_mut().enumerate() {
                *word = word.wrapping_add(state.memory[offset + index]);
            }
            mix(&mut words);
            state.memory[offset..offset + 8].copy_from_slice(&words);
        }
        state.generate();
        Self { state: shared }
    }

    /// An independent native probe of the same two ISAAC words consumed by one double draw.
    pub fn next_u64(&mut self) -> u64 {
        let state = Rc::make_mut(&mut self.state);
        (u64::from(state.next_word()) << 32) | u64::from(state.next_word())
    }

    pub fn next_f64(&mut self) -> f64 {
        let state = Rc::make_mut(&mut self.state);
        let high = state.next_word() & 0x1f_ffff;
        let low = state.next_word();
        (f64::from(high) * 4_294_967_296.0 + f64::from(low)) / 9_007_199_254_740_992.0
    }

    /// Effect.nextBetween is half-open even if the addition rounds up to its upper endpoint.
    pub fn next_between(&mut self, min: f64, max: f64) -> f64 {
        let value = self.next_f64() * (max - min) + min;
        if value != max || min >= max || !max.is_finite() {
            return value;
        }
        if max == 0.0 {
            return -f64::from_bits(1);
        }
        f64::from_bits(if max > 0.0 {
            max.to_bits() - 1
        } else {
            max.to_bits() + 1
        })
    }
}

/// Nested gameplay stream labels use the same decimal ticket as the actual JS host.
pub fn seed_ticket(value: f64) -> String {
    #[cfg(target_arch = "wasm32")]
    {
        format_host_number(value)
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        if value != 0.0 && value < 0.000_001 {
            format!("{value:e}")
        } else {
            value.to_string()
        }
    }
}

impl IsaacState {
    fn next_word(&mut self) -> u32 {
        if self.remaining == 0 {
            self.generate();
            self.remaining = 256;
        }
        self.remaining -= 1;
        self.result[self.remaining]
    }

    fn generate(&mut self) {
        self.counter = self.counter.wrapping_add(1);
        self.last_result = self.last_result.wrapping_add(self.counter);
        for index in 0..256 {
            self.accumulator ^= match index & 3 {
                0 => self.accumulator << 13,
                1 => self.accumulator >> 6,
                2 => self.accumulator << 2,
                _ => self.accumulator >> 16,
            };
            self.accumulator = self
                .accumulator
                .wrapping_add(self.memory[(index + 128) & 255]);
            let current = self.memory[index];
            let lookup =
                usize::try_from((current >> 2) & 255).expect("An 8-bit ISAAC index fits usize");
            let next =
                self.memory[lookup].wrapping_add(self.accumulator.wrapping_add(self.last_result));
            self.memory[index] = next;
            let lookup =
                usize::try_from((next >> 10) & 255).expect("An 8-bit ISAAC index fits usize");
            self.last_result = self.memory[lookup].wrapping_add(current);
            self.result[index] = self.last_result;
        }
    }
}

fn mix(words: &mut [u32; 8]) {
    words[0] ^= words[1] << 11;
    words[3] = words[3].wrapping_add(words[0]);
    words[1] = words[1].wrapping_add(words[2]);
    words[1] ^= words[2] >> 2;
    words[4] = words[4].wrapping_add(words[1]);
    words[2] = words[2].wrapping_add(words[3]);
    words[2] ^= words[3] << 8;
    words[5] = words[5].wrapping_add(words[2]);
    words[3] = words[3].wrapping_add(words[4]);
    words[3] ^= words[4] >> 16;
    words[6] = words[6].wrapping_add(words[3]);
    words[4] = words[4].wrapping_add(words[5]);
    words[4] ^= words[5] << 10;
    words[7] = words[7].wrapping_add(words[4]);
    words[5] = words[5].wrapping_add(words[6]);
    words[5] ^= words[6] >> 4;
    words[0] = words[0].wrapping_add(words[5]);
    words[6] = words[6].wrapping_add(words[7]);
    words[6] ^= words[7] << 8;
    words[1] = words[1].wrapping_add(words[6]);
    words[7] = words[7].wrapping_add(words[0]);
    words[7] ^= words[0] >> 9;
    words[2] = words[2].wrapping_add(words[7]);
    words[0] = words[0].wrapping_add(words[1]);
}
