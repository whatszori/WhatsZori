import { describe, expect, it } from 'vitest';
import { fillReply, matchReplies } from './quickReplies';
import { cleanShortcut } from '../settings/sections/QuickRepliesSection';

const list = [
  { shortcut: 'hours', text: 'We are open 9 to 6' },
  { shortcut: 'price', text: 'Prices are on the site' },
  { shortcut: 'адрес', text: 'Улица Ленина, 5' },
];

describe('quick replies', () => {
  it('finds by shortcut first, then by text', () => {
    expect(matchReplies(list, 'pr')[0].shortcut).toBe('price');
    expect(matchReplies(list, 'open')[0].shortcut).toBe('hours');
    expect(matchReplies(list, 'АДР')[0].shortcut).toBe('адрес');
    expect(matchReplies(list, '')).toHaveLength(3);
    expect(matchReplies(list, 'zzz')).toHaveLength(0);
  });
  it('fills {name} with the first name, not a number', () => {
    expect(fillReply('Hi {name}!', { name: 'Anna Petrova', isGroup: false })).toBe('Hi Anna!');
    expect(fillReply('Hi {name}!', { name: '+49 170 1234', isGroup: false })).toBe('Hi !');
    expect(fillReply('Hello {NAME}', { name: 'Design team', isGroup: true })).toBe(
      'Hello Design team',
    );
  });
  it('keeps shortcuts to one word', () => {
    expect(cleanShortcut('/Opening hours!')).toBe('Opening-hours');
    expect(cleanShortcut('  цена ')).toBe('цена');
  });
});
