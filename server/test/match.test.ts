import { describe, expect, it } from 'vitest';
import { distance, judge, normalize } from '../src/game/match.js';

describe('normalize', () => {
  it('removes accents, case and punctuation', () => {
    expect(normalize('  Beyoncé Knowles-Carter! ')).toBe('beyonce knowles carter');
  });
  it('removes a first "the"', () => {
    expect(normalize('The Rock')).toBe('rock');
    expect(normalize('Theodore')).toBe('theodore');
  });
});

describe('distance', () => {
  it('counts a swap of two letters as one', () => {
    expect(distance('pikachu', 'pikahcu')).toBe(1);
  });
  it('counts inserts and deletes', () => {
    expect(distance('cat', 'cats')).toBe(1);
    expect(distance('', 'abc')).toBe(3);
  });
});

describe('judge', () => {
  it('accepts the same name in another case and with accents', () => {
    expect(judge('beyonce', 'Beyoncé')).toBe('correct');
  });
  it('accepts a name with or without spaces', () => {
    expect(judge('spiderman', 'Spider-Man')).toBe('correct');
  });
  it('accepts one typo in a medium name', () => {
    expect(judge('Pikahcu', 'Pikachu')).toBe('correct');
  });
  it('accepts two typos in a long name', () => {
    expect(judge('Albert Einstien', 'Albert Einstein')).toBe('correct');
    expect(judge('Albrt Einstien', 'Albert Einstein')).toBe('correct');
  });
  it('accepts no typo in a short name', () => {
    expect(judge('cat', 'Cat')).toBe('correct');
    expect(judge('bat', 'Cat')).toBe('wrong');
  });
  it('asks the writer when the guess is one word of the name', () => {
    expect(judge('Einstein', 'Albert Einstein')).toBe('close');
  });
  it('asks the writer when the guess is one typo past the limit', () => {
    expect(judge('Pkiahcu', 'Pikachu')).toBe('close');
  });
  it('refuses a different name', () => {
    expect(judge('Mario', 'Pikachu')).toBe('wrong');
  });
  it('refuses an empty guess', () => {
    expect(judge('  !! ', 'Pikachu')).toBe('wrong');
  });
});
