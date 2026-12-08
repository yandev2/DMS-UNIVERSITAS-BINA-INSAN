import { describe, expect, it } from 'vitest';
import {
  formatTimelineNode,
  nodeKey,
  validateAncestryChainPure,
} from './correspondence.service.js';

describe('Correspondence Graph Pure Helpers', () => {
  it('menolak self-link pada surat yang sama', () => {
    const lookup = new Map<string, string | null>();
    expect(() =>
      validateAncestryChainPure('incoming_letter:10', 'incoming_letter:10', lookup),
    ).toThrow(/dirinya sendiri/);
  });

  it('mendeteksi siklus (circular reference) lintas surat masuk & surat keluar', () => {
    // outgoing:2 -> incoming:1 -> outgoing:2 (jika incoming:1 ditautkan ke outgoing:2)
    const lookup = new Map<string, string | null>([
      [nodeKey('outgoing_letter', 2), nodeKey('incoming_letter', 1)],
    ]);

    expect(() =>
      validateAncestryChainPure(
        nodeKey('incoming_letter', 1),
        nodeKey('outgoing_letter', 2),
        lookup,
      ),
    ).toThrow(/siklus/);
  });

  it('menolak kedalaman rantai korespondensi melebihi batas maksimal 25 tingkat', () => {
    const lookup = new Map<string, string | null>();
    for (let i = 1; i <= 26; i++) {
      lookup.set(nodeKey('incoming_letter', i), i < 26 ? nodeKey('incoming_letter', i + 1) : null);
    }

    expect(() =>
      validateAncestryChainPure(null, nodeKey('incoming_letter', 1), lookup, 25),
    ).toThrow(/batas maksimal 25/);
  });

  it('menerima rantai korespondensi valid hingga kedalaman 25', () => {
    const lookup = new Map<string, string | null>();
    for (let i = 1; i <= 25; i++) {
      lookup.set(nodeKey('incoming_letter', i), i < 25 ? nodeKey('incoming_letter', i + 1) : null);
    }

    const depth = validateAncestryChainPure(null, nodeKey('incoming_letter', 1), lookup, 25);
    expect(depth).toBe(25);
  });

  it('menyamarkan (masking) simpul korespondensi lintas unit ketika tidak berhak akses', () => {
    const source = {
      letterType: 'outgoing_letter' as const,
      id: 42,
      uuid: '00000000-0000-0000-0000-000000000042',
      number: '009/UNIVBI.SDM/SKL/XII/2026',
      subject: 'Surat Teguran Rahasia SDM',
      counterparty: 'Pegawai X',
      date: '2026-12-03',
      createdAt: new Date('2026-12-03T10:00:00Z'),
      status: 'published',
      unitName: 'Biro SDM',
      relationType: 'reply' as const,
      replyToLetterType: 'incoming_letter' as const,
      replyToLetterId: 10,
    };

    const masked = formatTimelineNode(source, false);
    expect(masked.masked).toBe(true);
    expect(masked.uuid).toBeNull();
    expect(masked.number).toBe('TERBATAS');
    expect(masked.subject).toBe('Surat Terkait (Akses Terbatas Unit Lain)');
    expect(masked.counterparty).toBe('Akses Terbatas');

    const visible = formatTimelineNode(source, true);
    expect(visible.masked).toBe(false);
    expect(visible.subject).toBe('Surat Teguran Rahasia SDM');
    expect(visible.number).toBe('009/UNIVBI.SDM/SKL/XII/2026');
  });
});
