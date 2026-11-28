import { describe, expect, it } from 'vitest';
import { fold, matchScore, otherLayout } from './search';

describe('fold', () => {
  it('ignores case, accents and ё', () => {
    expect(fold('Ёлка Café')).toBe('елка cafe');
    expect(fold('Йога')).toBe('йога');
  });
});

describe('otherLayout', () => {
  it('turns keys typed in the wrong layout around', () => {
    expect(otherLayout('fyyf')).toBe('анна');
    expect(otherLayout('ьфкл')).toBe('mark');
    expect(otherLayout('123')).toBeNull();
  });
});

describe('matchScore', () => {
  const jid = '491701234567@s.whatsapp.net';
  it('ranks the start of the name over a word over the middle', () => {
    expect(matchScore('Anna Petrova', jid, 'ann')).toBe(4);
    expect(matchScore('Anna Petrova', jid, 'pet')).toBe(3);
    expect(matchScore('Anna Petrova', jid, 'etro')).toBe(2);
    expect(matchScore('Anna Petrova', jid, 'xyz')).toBe(0);
  });
  it('finds with ё/е, in the other layout, and by number', () => {
    expect(matchScore('Алёна', jid, 'алена')).toBe(4);
    expect(matchScore('Анна', jid, 'fyy')).toBe(3);
    expect(matchScore('Someone', jid, '+49 170')).toBe(3);
    expect(matchScore('Someone', jid, '1234')).toBe(2);
    // digits inside words aren't a number search
    expect(matchScore('Someone', jid, 'room 12')).toBe(0);
  });
});
