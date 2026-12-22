const { buildSync } = require('esbuild');
const { runInNewContext } = require('node:vm');

function load(context) {
    const { text } = buildSync({
        entryPoints: ['graphics/pace.js'],
        bundle: true,
        format: 'iife',
        globalName: 'pace',
        write: false,
    }).outputFiles[0];
    return runInNewContext(text + ';pace', context);
}

function* job(clock, log) {
    for (let i = 0; i < 6; i++) {
        clock.now += 3;
        log.push(i);
        yield;
    }
    return 'ready';
}

test('long preparation hands the page back between short slices', async () => {
    const clock = { now: 0 };
    const log = [];
    const { paced } = load({
        performance: { now: () => clock.now },
        scheduler: { yield: async () => log.push('page') },
    });
    await expect(paced(job(clock, log))).resolves.toBe('ready');
    expect(log).toEqual([0, 1, 2, 'page', 3, 4, 5, 'page']);
});

test('the same preparation can run in one go and stops on a failure', async () => {
    const clock = { now: 0 };
    const { finish, paced } = load({ performance: { now: () => clock.now } });
    expect(finish(job(clock, []))).toBe('ready');
    function* broken() {
        yield;
        throw new Error('Incomplete model');
    }
    await expect(paced(broken())).rejects.toThrow('Incomplete model');
});

test('building the crew and the room can pause throughout', () => {
    const { readFileSync } = require('node:fs');
    // A plain call here would bring back a freeze of several seconds on a phone.
    expect(readFileSync('graphics/models.js', 'utf8')).toContain('await paced(crewSteps(');
    expect(readFileSync('graphics/pilot-floor.js', 'utf8')).toContain('await paced(roomSteps(');
});
