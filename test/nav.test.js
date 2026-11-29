import { describe, expect, test } from 'bun:test';
import { stepText, shapeRoute } from '../src/index.js';
const nav = require('../public/nav.js');

// A straight road east along the equator-ish: 3 points, ~1 km apart, with a turn in the middle.
const route = {
  distance: 2000,
  duration: 240,
  geometry: { coordinates: [[14.0, 46.0], [14.0128, 46.0], [14.0256, 46.0]] },
  steps: [
    { text: 'Head east', distance: 1000, type: 'depart', mod: '', lon: 14.0, lat: 46.0 },
    { text: 'Turn left onto A', distance: 1000, type: 'turn', mod: 'left', lon: 14.0128, lat: 46.0 },
    { text: 'Arrive at your destination', distance: 0, type: 'arrive', mod: '', lon: 14.0256, lat: 46.0 },
  ],
};

describe('step sentences', () => {
  test('a roundabout with no exit number still reads as a sentence', () => {
    expect(stepText({ name: 'Glavni trg', maneuver: { type: 'roundabout' } })).toBe('Enter the roundabout and take the exit onto Glavni trg');
  });
  test('motorway exits name the road, its number and where it goes', () => {
    expect(stepText({ name: 'Štajerska', ref: 'A1', destinations: 'A1: Maribor, Zagreb', exits: '12', maneuver: { type: 'off ramp', modifier: 'slight right' } })).toBe('Take the slight right ramp to exit 12 onto Štajerska (A1) towards Maribor');
  });
  test('a ferry is a ferry', () => expect(stepText({ name: 'Genova – Barcelona', mode: 'ferry', maneuver: { type: 'turn' } })).toBe('Take the ferry Genova – Barcelona'));
});

describe('route shape', () => {
  const osrm = { code: 'Ok', routes: [{ distance: 10, duration: 5, geometry: { coordinates: [] }, legs: [{ steps: [{ distance: 0, maneuver: { type: 'turn', modifier: 'left', location: [1, 2] } }, { name: 'X', distance: 5, maneuver: { type: 'turn', modifier: 'left', location: [3, 4] } }, { distance: 0, maneuver: { type: 'arrive', location: [5, 6] } }] }] }] };
  test('steps carry type, turn and place, and zero-length turns are dropped', () => {
    const { steps } = shapeRoute(osrm);
    expect(steps).toEqual([{ text: 'Turn left onto X', distance: 5, type: 'turn', mod: 'left', lon: 3, lat: 4 }, { text: 'Arrive at your destination', distance: 0, type: 'arrive', mod: '', lon: 5, lat: 6 }]);
  });
  test('a long route is not cut at 200 steps', () => {
    const many = { ...osrm, routes: [{ ...osrm.routes[0], legs: [{ steps: Array.from({ length: 900 }, (_, i) => ({ name: `R${i}`, distance: 10, maneuver: { type: 'turn', modifier: 'right', location: [i, 1] } })) }] }] };
    const j = shapeRoute(many);
    expect(j.steps.length).toBe(900);
    expect(j.stepsCut).toBeUndefined();
  });
});

describe('navigation maths', () => {
  const prep = nav.prepare(route);
  test('progress along the route', () => {
    expect(nav.locate(prep, [14.0, 46.0]).along).toBeLessThan(5);
    const mid = nav.locate(prep, [14.0128, 46.0]);
    expect(Math.abs(mid.along - 1000)).toBeLessThan(10);
    expect(mid.off).toBeLessThan(2);
  });
  test('off the route is measured in metres', () => {
    const o = nav.locate(prep, [14.0128, 46.001]);
    expect(Math.abs(o.off - 111)).toBeLessThan(5);
  });
  test('the next turn and the distance to it', () => {
    const near = nav.upcoming(prep, 400);
    expect(near.index).toBe(1);
    expect(near.distance).toBe(600);
    expect(nav.upcoming(prep, 1500).index).toBe(2);
    expect(nav.upcoming(prep, 1990).distance).toBe(10);
  });
  test('arrows turn the way the road does', () => {
    expect(nav.arrow({ mod: 'left' })).toBe(-90);
    expect(nav.arrow({ mod: 'sharp right' })).toBe(135);
    expect(nav.arrow({ mod: '' })).toBe(0);
  });
  test('time left shrinks with distance', () => expect(nav.remaining(route, 500)).toEqual({ distance: 1500, duration: 180 }));
});
