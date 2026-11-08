use serde::Deserialize;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;
use crate::light_numeric::pow;
use crate::light_radiance::LightRadiance;

// The observation owns only incident Board light and point identity. Renderer fields remain
// opaque Config data; neither surface grading nor shadow appearance contributes energy.
#[derive(Deserialize)]
struct Lighting {
    frames: Vec<Point>,
}

#[derive(Deserialize)]
struct Point {
    uid: String,
    time: GameTime,
    blend: Blend,
    frame: Frame,
}

#[derive(Deserialize)]
struct Blend {
    duration: f64,
}

#[derive(Deserialize)]
struct Frame {
    board: Ambient,
}

#[derive(Deserialize)]
struct Ambient {
    color: String,
    intensity: f64,
}

#[derive(Clone, Copy, Default)]
struct BoardSample {
    radiance: LightRadiance,
    intensity: f64,
}

enum TimelineSegment<'a> {
    Empty,
    Settled(&'a Point),
    Blending {
        from: &'a Point,
        to: &'a Point,
        elapsed: f64,
    },
}

fn invalid(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        format!("TS-admitted Atmosphere observation is invalid: {error}."),
    )
}

fn read_lighting(config: &GameConfig, uid: Option<&str>) -> Result<Option<Lighting>, EngineError> {
    uid.and_then(|uid| config.atmospheres.get(uid))
        .and_then(|value| value.get("lighting"))
        .map(|value| serde_json::from_value(value.clone()).map_err(invalid))
        .transpose()
}

fn effective_uid<'a>(
    config: &'a GameConfig,
    context: &'a CheckpointState,
    space: &str,
) -> Option<&'a str> {
    context
        .atmosphere_by_space
        .as_ref()
        .and_then(|states| states.get(space))
        .map(|state| state.atmosphere_uid.as_str())
        .or_else(|| {
            context
                .space_uid_by_instance
                .get(space)
                .and_then(|uid| config.spaces.get(uid))
                .and_then(|value| value["atmosphereUid"].as_str())
        })
}

fn segment(lighting: Option<&Lighting>, time: f64) -> TimelineSegment<'_> {
    let Some(frames) = lighting.map(|lighting| lighting.frames.as_slice()) else {
        return TimelineSegment::Empty;
    };
    match frames {
        [] => return TimelineSegment::Empty,
        [point] => return TimelineSegment::Settled(point),
        _ => (),
    }
    let next = frames.iter().position(|point| f64::from(point.time) > time);
    let target = &frames[next.unwrap_or(0)];
    let point = &frames[match next {
        Some(index) if index > 0 => index - 1,
        Some(_) | None => frames.len() - 1,
    }];
    let duration = target.blend.duration;
    let wrap = if next.is_none() { 1440.0 } else { 0.0 };
    let scaled = (f64::from(target.time) + wrap - duration) * 10_000.0;
    let lower = scaled.floor();
    // Point times are canonical clock values; duration retains its finite authored fraction.
    // This signed opening is not a cyclic clock. Match JS half ties toward +infinity.
    let rounded = if scaled - lower < 0.5 {
        lower
    } else {
        lower + 1.0
    };
    let start = rounded / 10_000.0;
    if time < start {
        TimelineSegment::Settled(point)
    } else {
        TimelineSegment::Blending {
            from: point,
            to: target,
            elapsed: (time - start) / duration,
        }
    }
}

fn sweep(progress: f64, x: f64) -> f64 {
    let coordinate = x.clamp(0.0, 1.0);
    let value = ((progress * 1.5 - coordinate) / 0.5).clamp(0.0, 1.0);
    value * value * (3.0 - 2.0 * value)
}

fn frame(point: &Point) -> Result<BoardSample, EngineError> {
    let ambient = &point.frame.board;
    Ok(BoardSample {
        radiance: LightRadiance::from_encoded(&ambient.color, ambient.intensity)?,
        intensity: ambient.intensity,
    })
}

fn blend(from: BoardSample, to: BoardSample, progress: f64) -> BoardSample {
    let weight = progress.clamp(0.0, 1.0);
    let intensity = from.intensity * (1.0 - weight) + to.intensity * weight;
    let channel = |from: f64, to: f64| {
        if intensity == 0.0 {
            return 0.0;
        }
        let energy = from * (1.0 - weight) + to * weight;
        // The shared TS sampler encodes/rounds the blended light once, then headless reads
        // decode that exact color. Retain that quantization between daily and weather blends.
        let encoded = (pow(energy / intensity, 1.0 / 2.2) * 255.0).round();
        pow(encoded / 255.0, 2.2) * intensity
    };
    BoardSample {
        radiance: LightRadiance {
            red: channel(from.radiance.red, to.radiance.red),
            green: channel(from.radiance.green, to.radiance.green),
            blue: channel(from.radiance.blue, to.radiance.blue),
        },
        intensity,
    }
}

fn sample(lighting: Option<&Lighting>, time: f64, x: f64) -> Result<BoardSample, EngineError> {
    match segment(lighting, time) {
        TimelineSegment::Empty => Ok(BoardSample::default()),
        TimelineSegment::Settled(point) => frame(point),
        TimelineSegment::Blending { from, to, elapsed } => {
            if elapsed == 0.0 {
                return frame(from);
            }
            let progress = sweep(elapsed, x);
            if progress == 0.0 {
                return frame(from);
            }
            if progress == 1.0 {
                return frame(to);
            }
            Ok(blend(frame(from)?, frame(to)?, progress))
        }
    }
}

/// Context selects the effective environment; the supplied pinned clock samples both fronts.
pub fn sample_board(
    config: &GameConfig,
    context: &CheckpointState,
    space: &str,
    time: f64,
    normalized_x: f64,
) -> Result<LightRadiance, EngineError> {
    let current = read_lighting(config, effective_uid(config, context, space))?;
    let sample = sample(current.as_ref(), time, normalized_x)?;
    let transition = context
        .atmosphere_by_space
        .as_ref()
        .and_then(|states| states.get(space))
        .and_then(|state| state.transition.as_ref());
    let Some(transition) = transition else {
        return Ok(sample.radiance);
    };
    let from = read_lighting(config, Some(&transition.from_atmosphere_uid))?;
    Ok(blend(
        self::sample(from.as_ref(), time, normalized_x)?,
        sample,
        sweep(transition.elapsed / transition.duration, normalized_x),
    )
    .radiance)
}

/// Daily phases follow point times through visual blends; an active handoff has no phase.
pub fn matches_point(
    config: &GameConfig,
    facts: &CheckpointState,
    context: &CheckpointState,
    space: &str,
    atmosphere_uid: &str,
    point_uid: Option<&str>,
) -> Result<bool, EngineError> {
    if !context.space_uid_by_instance.contains_key(space)
        || effective_uid(config, context, space) != Some(atmosphere_uid)
        || context
            .atmosphere_by_space
            .as_ref()
            .and_then(|states| states.get(space))
            .is_some_and(|state| state.transition.is_some())
    {
        return Ok(false);
    }
    let Some(point_uid) = point_uid else {
        return Ok(true);
    };
    let lighting = read_lighting(config, Some(atmosphere_uid))?;
    Ok(match segment(lighting.as_ref(), f64::from(facts.time)) {
        TimelineSegment::Settled(point) | TimelineSegment::Blending { from: point, .. } => {
            point.uid == point_uid
        }
        TimelineSegment::Empty => false,
    })
}
