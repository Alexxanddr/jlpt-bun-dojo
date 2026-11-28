import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interpretGoal} from '../trainer/static/practice-goal.js';

test('recognizes Italian and English practice goals, preserving explicit counts and uniqueness', () => {
  const goal = (minimum, maximum, distinct, demonstratives = false) =>
    ({goal: {particles: {minimum, maximum, distinct}, demonstratives}});
  assert.deepEqual(interpretGoal('Vorrei esercitarmi con le particelle'), goal(4, 5, false));
  assert.deepEqual(interpretGoal('Frasi con quattro o cinque particelle insieme'), goal(4, 5, false));
  assert.deepEqual(interpretGoal('A sentence with 4–5 distinct particles'), goal(4, 5, true));
  assert.deepEqual(interpretGoal('Usa cinque particelle tutte diverse e il sistema こ・そ・あ・ど'), goal(5, 5, true, true));
  assert.deepEqual(interpretGoal('Particles in one sentence'), goal(4, 5, false));
  assert.deepEqual(interpretGoal('Kosoado demonstratives'), {goal: {particles: null, demonstratives: true}});
  assert.deepEqual(interpretGoal('  '), {goal: null});
  assert.deepEqual(interpretGoal('4 or 8 sentences using particles'), {error: 'goalClarifyCount'});
});
