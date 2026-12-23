// The 3D room, 2D fallback, old bench and UI can ship independently.
// Check in one fingerprint only after rendering all of them from this crew.
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { stations } = require('../graphics/pilot-run');

function digest(files) {
    const hash = createHash('sha256');
    for (const file of files) {
        const data = readFileSync(join(__dirname, '..', file));
        hash.update(file)
            .update('\0')
            .update(/\.c?js$/.test(file) ? data.toString().replace(/\r\n/g, '\n') : data);
    }
    return hash.digest('hex');
}

function castRevision() {
    const crew = stations.map(({ owner }) => owner.toLowerCase());
    const views = ['home', ...stations.map(({ id }) => id), ...crew];
    return {
        cast: digest([
            'assets/lab/team.glb',
            'assets/lab/drape.webp',
            ...crew.map(id => 'assets/lab/portraits/' + id + '.webp'),
            ...crew.map(id => 'assets/lab/turnarounds/' + id + '.webp'),
            'graphics/lab-sheet.js',
            'graphics/lab-turnaround.js',
            'graphics/lab-portrait.js',
            'graphics/lab-articulation.js',
            'graphics/lab-garment.js',
            'graphics/lab-complexion.js',
            'assets/lab/portraits/mattes.webp',
            'graphics/lab-likeness.js',
            'graphics/lab-strands.js',
            'graphics/hair-guides.js',
            'graphics/lab-groom.js',
            'graphics/lab-performance.js',
            'graphics/lab-motion.js',
            'graphics/lab-prosody.js',
            'graphics/pilot-speech.js',
            'graphics/pilot-lines.js',
        ]),
        headshots: digest([
            'scripts/cast-portraits.cjs',
            ...[...crew, 'pipette'].map(id => 'assets/lab/headshots/' + id + '.webp'),
        ]),
        room: digest([
            // A change to the opening pose or light can otherwise leave
            // the homepage and Data Saver at a different bench or hour.
            'graphics/pilot-nav.js',
            'graphics/pilot-crew.js',
            'graphics/lab-room.js',
            'graphics/lab-architecture.js',
            'graphics/lab-atmosphere.js',
            'graphics/lab-lighting.js',
            'assets/lab/studio.webp',
            'assets/lab/studio.avif',
            ...views.flatMap(id =>
                ['', '-portrait'].map(suffix => 'assets/lab/floor/' + id + suffix + '.avif')
            ),
        ]),
        bench: digest([
            'assets/lab/bench/room.webp',
            ...['room', 'ava', 'max', 'mira'].flatMap(id =>
                ['', '-small'].map(suffix => 'assets/lab/bench/' + id + suffix + '.avif')
            ),
        ]),
    };
}

if (require.main === module) {
    writeFileSync(
        join(__dirname, '../graphics/cast-revision.json'),
        JSON.stringify(castRevision(), null, 4) + '\n'
    );
}
module.exports = castRevision;
