// One instance per bench. Lengths are glass diameters, positive y points down.
// The host chooses the absolute tick. Seeking backwards reconstructs the
// unperturbed experiment, so presentation rate cannot change the trajectory.
use std::cell::RefCell;
const DT: f32 = 1.0 / 120.0;
const N: usize = 64;
const SLOW: f32 = 9.4;
const G: f32 = 9.81 / (0.078 * SLOW * SLOW);
const START: f32 = -0.425;
const CONTACT: f32 = -0.1545;

struct Tank {
    tick: u32,
    vy: f32,
    // y, rotation, angular speed, touch intensity, surface height samples
    out: [f32; N + 4],
    velocity: [f32; N],
}

impl Tank {
    const fn new() -> Self {
        let mut out = [0.; N + 4];
        out[0] = START;
        Self {
            tick: 0,
            vy: 0.,
            out,
            velocity: [0.; N],
        }
    }
    fn impulse(&mut self, centre: f32, power: f32) {
        for (i, v) in self.velocity.iter_mut().enumerate() {
            let r = (i as f32 - centre) / 6.;
            let shape = (1. - r * r).max(0.);
            *v = (*v + power * shape * shape).clamp(-2.5, 2.5);
        }
    }
    fn step(&mut self, drop: bool, pressure: f32) {
        let t = self.tick as f32 * DT;
        self.tick += 1;
        if drop {
            // Resolve contact within a step, including the fractional final
            // interval in free fall. Time is dilated for the macro shot.
            let hit = 4.08;
            let duration = (2. * (CONTACT - START) / G).sqrt();
            let air = ((t + DT).min(hit) - t.max(hit - duration)).max(0.);
            self.out[0] += air * (self.vy + 0.5 * G * air);
            self.vy += G * air;
            if t < hit && t + DT >= hit {
                self.impulse(0., -1.6);
            }
            let wet = (t + DT - hit).clamp(0., DT);
            if wet > 0. {
                // Linearised buoyancy and drag near the floating equilibrium.
                self.vy -= wet * (84. * self.out[0] + (6.5 + 0.05 * pressure) * self.vy);
                self.out[0] += wet * self.vy;
            }
        }
        self.out[1] += DT * self.out[2];
        self.out[2] *= 0.97775;
        self.out[3] *= 0.98347;
        // Damped wave equation along a radius. Reflect at centre and wall,
        // advance all velocities before moving heights. CFL = 72/120.
        let h = &mut self.out[4..];
        for (i, v) in self.velocity.iter_mut().enumerate() {
            let lap = h[if i == 0 { 1 } else { i - 1 }] + h[if i == N - 1 { N - 2 } else { i + 1 }]
                - 2. * h[i];
            *v = (*v + DT * (5184. * lap - 15. * h[i])) * 0.979;
        }
        for (h, v) in h.iter_mut().zip(self.velocity.iter()) {
            *h += DT * v;
        }
    }
}

thread_local! { static TANK: RefCell<Tank> = const { RefCell::new(Tank::new()) }; }

#[no_mangle]
pub extern "C" fn reset() {
    TANK.with_borrow_mut(|tank| *tank = Tank::new());
}

#[no_mangle]
pub extern "C" fn stir(speed: f32, radius: f32) {
    TANK.with_borrow_mut(|tank| {
        tank.out[2] = speed.clamp(-8., 8.);
        tank.out[3] = 1.;
        tank.impulse(radius.clamp(0., 1.) * 63., -0.82);
    });
}

#[no_mangle]
pub extern "C" fn advance(target: u32, drop: bool, pressure: f32) -> *const f32 {
    TANK.with_borrow_mut(|tank| {
        if target < tank.tick {
            *tank = Tank::new();
        }
        while tank.tick < target.min(2040) {
            tank.step(drop, pressure);
        }
        tank.out.as_ptr()
    })
}
