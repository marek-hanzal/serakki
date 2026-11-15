use crate::engine_error::{EngineError, ErrorKind};

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// The outer canonical write owns the sole mutable gameplay stream. Child world
/// savepoints borrow it: a blocked child does not rewind accepted Tick randomness.
pub struct WorldRandom {
    state: [u32; 4],
    drawn: bool,
}

impl WorldRandom {
    pub fn new(state: [u32; 4]) -> Result<Self, EngineError> {
        if state == [0; 4] {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "World RNG state must not be all zero.",
            ));
        }
        Ok(Self {
            state,
            drawn: false,
        })
    }

    pub fn state(&self) -> [u32; 4] {
        self.state
    }
    pub fn drawn(&self) -> bool {
        self.drawn
    }

    /// xoshiro128** 1.1: explicitly wrapping uint32 operations, shared known vectors.
    pub fn next_u32(&mut self) -> u32 {
        let result = self.state[1].wrapping_mul(5).rotate_left(7).wrapping_mul(9);
        let shift = self.state[1] << 9;
        self.state[2] ^= self.state[0];
        self.state[3] ^= self.state[1];
        self.state[1] ^= self.state[2];
        self.state[0] ^= self.state[3];
        self.state[2] ^= shift;
        self.state[3] = self.state[3].rotate_left(11);
        self.drawn = true;
        result
    }

    pub fn next_f64(&mut self) -> f64 {
        f64::from(self.next_u32()) / 4_294_967_296.0
    }

    /// The multiply and add are separate operations; the excluded endpoint must
    /// remain excluded when IEEE rounding reaches max.
    pub fn next_between(&mut self, min: f64, max: f64) -> f64 {
        let width = max - min;
        let scaled = self.next_f64() * width;
        let value = scaled + min;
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

    #[expect(
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "Safe positive integer bounds and span are checked before drawing; the bounded product is intentionally floored and clamped."
    )]
    pub fn inclusive(&mut self, lo: u64, hi: u64) -> Result<u64, EngineError> {
        let span = hi.checked_sub(lo).and_then(|width| width.checked_add(1));
        let Some(span) = span.filter(|span| *span <= MAX_SAFE_INTEGER && hi <= MAX_SAFE_INTEGER)
        else {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Random integer range is invalid.",
            ));
        };
        if span == 1 {
            return Ok(lo);
        }
        Ok(hi.min(lo + (self.next_f64() * span as f64).floor() as u64))
    }

    pub fn index(&mut self, count: usize) -> Result<usize, EngineError> {
        let hi = count
            .checked_sub(1)
            .and_then(|value| u64::try_from(value).ok())
            .ok_or_else(|| {
                EngineError::new(ErrorKind::InvalidRuntime, "Random selection is empty.")
            })?;
        usize::try_from(self.inclusive(0, hi)?).map_err(|_| {
            EngineError::new(
                ErrorKind::InvalidRuntime,
                "Random selection exceeds addressable memory.",
            )
        })
    }
}
