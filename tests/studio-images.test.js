const { readFileSync } = require('node:fs');
const sharp = require('sharp');

test.each(['format', 'crema', 'temperature'])(
    '%s retains its original colour and softens just the edges',
    async name => {
        const file = 'assets/science/' + name;
        const original = readFileSync(file + '-720.webp');
        const soft = readFileSync(file + '-soft.webp');
        // The WebP container has a 12-byte header. Its VP8 colour chunk must
        // be byte-identical, even when a different encoder produces the alpha.
        expect(
            soft.subarray(soft.length - original.length + 12).equals(original.subarray(12))
        ).toBe(true);
        const { data, info } = await sharp(soft)
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
        expect(info).toMatchObject({ width: 720, height: 720, channels: 4 });
        const alpha = (x, y) => data[4 * (y * 720 + x) + 3];
        expect(alpha(360, 360)).toBe(255);
        for (const coordinate of [0, 719]) {
            expect(alpha(coordinate, 360)).toBeLessThan(3);
            expect(alpha(360, coordinate)).toBeLessThan(3);
        }
        expect(alpha(90, 360)).toBeCloseTo(128, -1);
    }
);
