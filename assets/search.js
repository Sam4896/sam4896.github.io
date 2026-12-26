(function () {
  'use strict';

  /**
   * Search from an immutable state using the observed loss for each slider trial.
   * `propose` returns a new state for a zero-based dimension and a signed fraction
   * of its full slider span. `loss` returns a finite, nonnegative score to minimize.
   * Return the starting observation and each trial with the best observation so far.
   */
  function exploreTrials(start, dimensionCount, propose, loss) {
    const maximumProposals = 48;
    let step = 0.25;
    let best = start;
    let bestLoss = loss(start);
    const trials = [{ candidate: start, loss: bestLoss, best, bestLoss }];

    while (dimensionCount > 0 && trials.length <= maximumProposals && bestLoss > 0) {
      const previousPassLoss = bestLoss;
      for (let dimension = 0; dimension < dimensionCount && trials.length <= maximumProposals; dimension += 1) {
        // Compare both directions from the same state, even if the first trial improves it.
        const base = best;
        for (const direction of [-1, 1]) {
          const candidate = propose(base, dimension, direction * step);
          const candidateLoss = loss(candidate);
          if (candidateLoss < bestLoss) {
            best = candidate;
            bestLoss = candidateLoss;
          }
          trials.push({ candidate, loss: candidateLoss, best, bestLoss });
        }
      }

      // Keep exploring at this scale while a pass cuts the loss substantially.
      if (bestLoss >= 0.7 * previousPassLoss) step /= 2;
    }

    return trials;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { exploreTrials };
  if (typeof window !== 'undefined') window.exploreTrials = exploreTrials;
}());
