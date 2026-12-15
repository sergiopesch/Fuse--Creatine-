# Reading a FUSE pilot run

The team asks two different questions about the same simulated square. When does the last connected piece break apart? How much of the sample still forms clumps after 15 seconds in coffee? A square can break up quickly and leave a cloudy trail of fragments.

The game screens for **breakup within 6.0 seconds** and **at most 50 mg of undispersed material at 15 seconds**. These are fictional screening thresholds. FUSE has no physical validation for the rates, masses or thresholds used in this game. No result establishes molecular dissolution, flavour, safety, shelf life or a health benefit.

## What changes from one station to the next

| Station | What the visitor changes | Consequence in the model |
| --- | --- | --- |
| Raw ingredients | Representative grain size in µm | Finer material exposes more surface. Very small grains tend to form cohesive groups. |
| Dry blending | Time in seconds | Dry pockets become less common. Additional mixing has a diminishing effect. |
| Compaction | Applied pressure in MPa | A dense core wets more slowly. A very loose core breaks early but releases clumps that disperse slowly. |
| Temperature | Initial coffee temperature in °C | A warmer cup accelerates both wetting and dispersion within this fictional range. |
| Stirring | Rotational speed in rpm | Liquid renewal speeds both processes. Increasing speed has diminishing returns. |
| Analysis | No additional setting | Read the breakup event and account for the mass that remains undispersed. |

The [project research memo](../research/science/instant-dissolving-creatine.md) discusses water access, particle size and clumping. Its proposed development tests are separate from this visitor exercise. The reference trial series in the earlier bench uses its own scripted units and outcomes. Do not reuse those readings as calibration data.

## Physical assumptions in the scene

The prototype dimensions below are illustrative. A product drawing and measured powder density would be needed to validate the fit.

| Stage | Geometry and timing |
| --- | --- |
| Preparation | A 35 mm weigh cup and 38 mm mixing cell handle one 3 g charge. A 19 mm square die filled to 12.2 mm holds about 4.40 mL of loose powder. |
| Press | The punch reaches the charge before compression. A finished 19 × 19 × 8.55 mm square has a bounding volume of 3.09 mL before rounding the edges. The side walls separate after the punch retracts. |
| Coffee | The 78 mm inside diameter and 52 mm depth give about 248.5 mL before sampling. A separate guard surrounds the glass. |
| Release | The bottom face leaves the support about 447 ms into Mixing. A 156 mm drop under 9.81 m/s² takes 178 ms. The 15 s measurement begins at contact, 625 ms into Mixing. |
| Sampling | The robot takes a 10 mL witness sample between 13.8 and 14.84 s. The optical reader takes a separate 10 mL sample during Analysis. Each draw lowers the nominal surface by 2.09 mm. The reference channel has its own supply. |

The wet specimen follows an authored damped motion. Its linear dimensions track the cube root of the remaining core fraction. The stirring motor ramps up and down. At zero rpm the inlet and impact can still disturb the surface. The readout estimates equivalent clumped mass for the original 3 g batch. Withdrawal affects the rendered volume only. The model assumes homogeneous sampling and does not simulate settling, fluid displacement by the solid or losses in the tubing. The optical scan illustrates the comparison and has no instrument calibration.

## How the readings are calculated

[The model](../graphics/pilot-model.js) takes a fixed 3,000 mg virtual sample and treats the cup geometry, liquid volume, ingredient composition and ambient temperature as constant across runs. Its two calculated quantities are breakup time `B` in seconds and dispersion rate `k` in inverse seconds. The coefficients are authored for the game. The same inputs always produce the same outcome, so visitors can change one setting and compare.

The clock starts at liquid contact. For the first fifth of `B`, the compact wets without losing mass. Over the remaining interval `D = 0.8 B`, material leaves the core at a uniform rate. Each released portion disperses with an exponential decay of the remaining clumped fraction. Let `u` be the time since wetting finished, clamped to the interval from zero to `D`.

```
core fraction       = 1 − u / D
clumped fraction    = (1 − exp(−k u)) / (k D) × exp(−k max(0, t − B))
dispersed fraction  = 1 − core fraction − clumped fraction
undispersed mass    = 3,000 mg × (core fraction + clumped fraction)
```

Evaluating these equations at elapsed time `t` gives the same readings after a pause, a skipped frame or a change of viewpoint. Breakup is resolved to 0.1 s. The display rounds undispersed mass up to the next whole milligram, so a trace cannot display as zero. Before breakup the remaining mass includes both the core and loose clumps. At the final reading only clumps remain.

The temperature display uses Newton cooling towards 21 °C with a 520 s time constant. The short trial uses the initial temperature to approximate both rates. The model omits changes in viscosity, acidity, evaporation, solubility limits and particle settling. “Dispersed” includes fine suspended particles. It cannot tell whether those particles have dissolved.

A failed run prompts a comparison at one station. The adviser tries alternatives while holding all other controls fixed. It favours a passing result or, if none of its single changes suffices, the largest reduction in combined relative time excess and log mass excess. A passing result still needs an independent physical comparison.

## Verification and reading

Run `npm test -- --runInBand tests/pilot-model.test.js`. The tests cover the reference run, a fragile square, a slow but well-dispersed square, the inclusive threshold, the 32 range corners, elapsed-time consistency and invalid inputs.

OpenStax *Chemistry 2e* distinguishes [solutions, colloids and suspensions](https://github.com/openstax/osbooks-chemistry-bundle/blob/main/modules/m68784/index.cnxml) and explains [solubility limits](https://github.com/openstax/osbooks-chemistry-bundle/blob/main/modules/m68782/index.cnxml). Its [integrated rate laws](https://github.com/openstax/osbooks-chemistry-bundle/blob/main/modules/m68791/index.cnxml) give the mathematical form of first-order decay. This game borrows that form for loss of clumped material. It assumes no chemical reaction in the cup.
