/* global module */
// Metres in the simulated lab. A 3 g concept compact laid flat in a coffee
// glass. The face is square and the Blender model's thickness is 45% of it.
const scale = Object.freeze({
    width: 0.019,
    thickness: 0.00855,
    diameter: 0.078,
    clearance: 0.156,
    gravity: 9.81,
    depth: 0.052,
    aliquot: 0.00001, // 10 mL
    bore: 0.016,
});

// All elevations reference the work cell on the island. Only the virtual
// camera magnifies the specimen. The liquid never scales with the viewport.
const bottom = 1.233;
const surface = bottom + scale.depth;
const seat = surface + scale.clearance;
const cell = Object.freeze({
    bottom,
    surface,
    seat,
    rim: bottom + 0.076,
    radius: scale.diameter / 2,
    loose: 0.0122,
    punch: seat + 0.046,
    guide: 1.598,
    angle: 0.34,
    // Each draw supplies either the witness vial or the optical cell.
    readerDepth: scale.aliquot / (Math.PI * (scale.bore / 2) ** 2),
    drawdown: scale.aliquot / (Math.PI * (scale.diameter / 2) ** 2),
});

// The lowest face falls 156 mm under gravity. Submersion and wobble
// start at first contact, never while the block is still on the die.
function specimenHeight(flight, wet, size, current) {
    const f = Math.min(1, Math.max(0, flight));
    const above = (1 - f * f) * scale.clearance;
    const half = (scale.thickness * size) / 2;
    const wetting = 1 - Math.exp(-wet * 35);
    const immersion = wetting * (half * 1.2 + 0.0065 * Math.exp(-wet * 11) * Math.sin(37 * wet));
    return surface + above + half - immersion - current * 0.003;
}

module.exports = { scale, cell, specimenHeight };
