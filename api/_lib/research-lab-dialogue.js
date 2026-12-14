// Each pair speaks in experiment order. A return to the same bench moves
// their discussion on, while readings come from that run's public metrics.
const exchanges = {
    'theo:mira': [
        ({ seconds }) => [
            `The model says ${seconds} seconds. Is the block too dense?`,
            'Could be. I’ll ease the press. Watch for a dry centre.',
        ],
        ({ grit }) => [
            `A grit score of ${grit}. What could be sinking to the bottom?`,
            'Small clumps, maybe. Let’s catch them with a filter.',
        ],
        ({ batchId }) => [
            `Can we slow down the replay of ${batchId}?`,
            'Watch the corners. That’s where I’d look for cracks.',
        ],
        ({ seconds }) => [
            `I get ${seconds} seconds in the model. What if I stop stirring?`,
            'Try it. I’ll keep the block the same for both cups.',
        ],
        ({ batchId }) => [
            `I’d like to try ${batchId} in espresso. Will it break the crema?`,
            'Let’s film it from above and track the gaps in the foam.',
        ],
        ({ grit }) => [
            `The model gives us ${grit} for grit. Shall we try a finer grind?`,
            'For the block, yes. Keep your coffee grind the same.',
        ],
        ({ seconds }) => [
            `So, ${seconds} seconds in the model. What do we test first?`,
            'A real cup. Time it, then check the bottom for grit.',
        ],
    ],
    'ava:theo': [
        ({ grit }) => [
            `A grit score of ${grit} for the latte. Could milk mask it?`,
            'I’ll split one shot. Milk in yours, water in mine.',
        ],
        ({ batchId }) => [
            'Can the panel taste the last sip too?',
            `I’ll mark the cups for ${batchId} so we leave the same amount.`,
        ],
        ({ taste }) => [
            `Even with a taste score of ${taste}, could it finish bitter?`,
            'Let’s include a plain latte so we can rule out the roast.',
        ],
        ({ grit }) => [
            `Grit comes in at ${grit}. What happens as the latte cools?`,
            'Let’s serve two rounds and log the temperature of each.',
        ],
        ({ batchId }) => [
            `Can we keep the foam out of the tasting for ${batchId}?`,
            'Sure. I’ll warm the milk without steaming it.',
        ],
        ({ taste }) => [
            `The model gives us ${taste} for taste. Let’s try a blind panel.`,
            'I’ll code the cups and shuffle the serving order.',
        ],
    ],
    'mira:jules': [
        ({ batchId }) => [
            'Jules, will the wetting aid reach the whole mix?',
            `I’ll sample ${batchId} at the top and bottom before pressing.`,
        ],
        ({ seconds }) => [
            `The model puts it at ${seconds} seconds. Is the aid doing much?`,
            'I’ll plan a batch without it, using the same press setting.',
        ],
        ({ grit }) => [
            `A grit score of ${grit}. Could the blend be separating?`,
            'I’ll compare the first and last blocks off the line.',
        ],
        ({ batchId }) => [
            `If we cut the carrier in ${batchId}, will the edges crumble?`,
            'Let’s weigh the crumbs after a trial packing run.',
        ],
        ({ taste }) => [
            `Could less wetting aid lift that taste score of ${taste}?`,
            'Let me check if the feeder can measure that small a change.',
        ],
        ({ batchId }) => [
            `Should I put ${batchId} on the pilot list?`,
            'Hold it for review. We need clearance for the wetting aid.',
        ],
    ],
    'max:nina': [
        ({ batchId }) => [
            'How do we spot blocks with too little creatine?',
            `Test ${batchId} block by block. Averages can hide outliers.`,
        ],
        ({ seconds }) => [
            `The model predicts ${seconds} seconds. That tells us little about dose.`,
            'Agreed. Keep the timing and dose checks separate.',
        ],
        ({ batchId }) => [
            `What if some of ${batchId} stays on the spoon?`,
            'Include a spoon rinse when you measure what’s left.',
        ],
        ({ grit }) => [
            `With a grit score of ${grit}, could we lose part of the dose?`,
            'Let’s measure how much stays in the bottom of the cup.',
        ],
        ({ batchId }) => [
            `Can we use the ingredient studies to back ${batchId}?`,
            'Only for the ingredient. The block needs its own tests.',
        ],
        ({ batchId }) => [
            `I’ve got a dose check for ${batchId}. What am I missing?`,
            'Repeat it across batches before we talk consistency.',
        ],
    ],
    'nina:max': [
        ({ seconds }) => [
            `The model predicts ${seconds} seconds. What stops the clock?`,
            'The last grain. Let’s film it in case bubbles hide it.',
        ],
        ({ batchId }) => [
            'Can the fizz tell us anything about absorption?',
            `No. ${batchId} only models what happens in the cup.`,
        ],
        ({ taste }) => [
            `Taste scores ${taste}. Can we tell if the fizz changes the flavour?`,
            'Only with a panel. I’d include a cup without the fizz.',
        ],
        ({ seconds }) => [
            `The model says ${seconds} seconds. Should that go on the pack?`,
            'No. We’d need repeatable tests in real cups first.',
        ],
        ({ batchId }) => [
            `How would we check the timing for ${batchId} independently?`,
            'Give two people the same film and compare their times.',
        ],
        ({ grit }) => [
            `A grit score of ${grit}. Is the speed test missing something?`,
            'Possibly. Let’s check for residue after the fizz stops.',
        ],
    ],
    'jules:pipette': [
        ({ batchId }) => [
            `Pipette, keep half of ${batchId} sealed for comparison.`,
            'Two labels ready. Sealed and exposed. When do we weigh them?',
        ],
        ({ batchId }) => [
            `Can you track moisture for ${batchId} through packing?`,
            'I’ll log humidity and time out of the wrapper.',
        ],
        ({ batchId }) => [
            `Pipette, how do we spot damage to ${batchId} in transit?`,
            'Photograph each corner before and after the shake test.',
        ],
        ({ batchId }) => [
            `Save the loose powder from ${batchId} for the weight check.`,
            'I’ll label each bag with the block it came from.',
        ],
        ({ batchId }) => [
            'Would you flag any gaps in the packing log?',
            `I’ll check every seal time for ${batchId}. No guessing.`,
        ],
        ({ batchId }) => [
            'Pipette, what do we need before this leaves the bench?',
            `For ${batchId}? A weight, a seal check and a signature.`,
        ],
    ],
    'nina:ava': [
        ({ taste }) => [
            `Taste scores ${taste}. Is that enough to say it masks bitterness?`,
            'No. I’d ask a panel to compare two coded cups.',
        ],
        ({ batchId }) => [
            'We need a patent check first. Can we plan ahead?',
            `I can draft the tasting sheet for ${batchId} while we wait.`,
        ],
        ({ grit }) => [
            `Grit came in at ${grit}. Could that skew the taste score?`,
            'It might. I’ll ask about texture and flavour separately.',
        ],
        ({ batchId }) => [
            `How do we avoid leading the tasters on ${batchId}?`,
            'Ask what they notice before we mention bitterness.',
        ],
        ({ taste }) => [
            `The taste score is ${taste}. Does that cover aroma?`,
            'I’d score aroma on its own, before the first sip.',
        ],
        ({ batchId }) => [
            `Let’s hold ${batchId} until the patent check is done.`,
            'Agreed. I’ll keep the blind tasting plan on file.',
        ],
    ],
};

function conversationLines(experiment, round) {
    const { leadAgentId, supportAgentId, batchResult } = experiment;
    const scenes = exchanges[`${leadAgentId}:${supportAgentId}`];
    const { dissolutionSeconds, gritScore, tasteCleanliness } = batchResult.metrics;
    return scenes[round % scenes.length]({
        batchId: batchResult.batchId,
        seconds: dissolutionSeconds,
        grit: gritScore,
        taste: tasteCleanliness,
    });
}

module.exports = { conversationLines };
