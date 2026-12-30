import { describe, it, expect } from 'vitest';
import { sanitizeEntries, simpleCluster, sanitizeEditedClusters, clusterEntries, themesFromAi } from './priorityService';

describe('sanitizeEntries', () => {
  it('keeps up to 3 short distinct ideas', () => {
    expect(sanitizeEntries(['  Falta de  comunicação ', 'falta de comunicacao', 'SLA', 'Escopo', 'Extra'])).toEqual(['Falta de comunicação', 'SLA', 'Escopo']);
  });
  it('accepts a single string and drops junk', () => {
    expect(sanitizeEntries('Pagamento')).toEqual(['Pagamento']);
    expect(sanitizeEntries([1, null, '', '<>', '<b>'])).toEqual(['b']);
  });
  it('cuts long ideas to 60 chars', () => {
    expect(sanitizeEntries(['a'.repeat(100)])[0]).toHaveLength(60);
  });
});

describe('simpleCluster', () => {
  it('groups phrases sharing a main word', () => {
    const c = simpleCluster(['Falta de comunicação', 'Comunicação ruim', 'Escopo vago', 'escopo mal escrito', 'Pagamento']);
    const com = c.find(x => x.members.includes('Falta de comunicação'))!;
    expect(com.members).toContain('Comunicação ruim');
    expect(com.label.toLowerCase()).toContain('comunica');
    const esc = c.find(x => x.members.includes('Escopo vago'))!;
    expect(esc.members).toContain('escopo mal escrito');
    expect(c.every(x => x.id.startsWith('t'))).toBe(true);
  });
});

describe('clusterEntries', () => {
  it('falls back to simple grouping when there is no API key', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const r = await clusterEntries(['a b', 'comunicação', 'comunicação ruim'], 'Pergunta');
    expect(r.method).toBe('simples');
    expect(r.note).toBe('sem_chave');
  });
});

describe('sanitizeEditedClusters', () => {
  it('needs at least two named themes', () => {
    expect(sanitizeEditedClusters([{ label: 'A', members: [] }])).toBeNull();
    const ok = sanitizeEditedClusters([{ label: ' A ', members: ['x'] }, { label: 'B', members: [] }, { label: '' }]);
    expect(ok?.map(c => c.label)).toEqual(['A', 'B']);
  });
});

describe('themesFromAi', () => {
  const items = [{ text: 'Falta de comunicação', count: 2 }, { text: 'Ninguém avisa', count: 1 }, { text: 'SLA ruim', count: 1 }, { text: 'Escopo vago', count: 1 }];
  it('keeps valid numbers once and sends left-out ideas to simple grouping', () => {
    const c = themesFromAi(JSON.stringify({ themes: [{ label: 'comunicação', items: [0, 1, 1, 99] }, { label: 'Indicadores', items: [2, 0] }] }), items);
    expect(c[0]).toMatchObject({ label: 'Comunicação', count: 3, members: ['Falta de comunicação', 'Ninguém avisa'] });
    expect(c.find(x => x.label === 'Indicadores')?.members).toEqual(['SLA ruim']);
    expect(c.some(x => x.members.includes('Escopo vago'))).toBe(true);
  });
  it('rejects malformed output', () => {
    expect(() => themesFromAi('{"temas": []}', items)).toThrow();
    expect(() => themesFromAi('not json', items)).toThrow();
  });
});
