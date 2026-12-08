// Shared build-time data helpers for The Stargate SG-1 Companion.
// Everything here reads only data already in this repo:
// data/stargate-sg1-companion-export.json and src/data/questions.json.
import exp from '../../data/stargate-sg1-companion-export.json';
import questionsJson from '../data/questions.json';
// @ts-ignore plain JS briefing builder shared with the downloads script
import { buildBriefingContext } from './briefing.mjs';

// Series-wide context for the Before You Watch briefing (prior
// summaries, appearance and arc data). The film summary is patched in
// by EpisodeView from src/data/movie.json via setMovieSummary.
export const briefingContext = buildBriefingContext(exp as any);

export interface ExportEpisode {
  code: string; season: number; number: number; title: string;
  airDate: string; runtime: number; tvmazeRating: number;
  summary: string; wikiSynopsis: string; longPlot: string;
  writer: string; director: string; productionCode: string;
  imageUrl: string; wikiUrl: string; tvmazeUrl: string;
  guestCast: { character: string; actor: string }[];
  quotes: any; trivia: string;
}

const eps = (exp as any).episodes as ExportEpisode[];
export const exportEpisodes: ExportEpisode[] = [...eps].sort(
  (a, b) => a.season - b.season || a.number - b.number
);
export const exportByCode = new Map(exportEpisodes.map((e) => [e.code, e]));

export interface ExportLibrary {
  slug: string; name: string; category: string; actor: string | null;
  description: string | null; detail: string | null;
  gateAddress: string | null; firstEpisode: string | null;
  lastEpisode: string | null; imageUrl: string | null;
}
export const exportLibraryBySlug = new Map<string, ExportLibrary>(
  ((exp as any).library as ExportLibrary[]).map((l) => [l.slug, l])
);

export const questionsByCode = questionsJson as Record<string, string[]>;

// Names used in episode frontmatter that belong to a merged canonical entry.
export const NAME_ALIASES: Record<string, string> = {
  'Dr. Daniel Jackson': 'daniel-jackson',
  'Lt. Colonel Cameron Mitchell': 'cameron-mitchell',
  'Lt. Gen. George Hammond': 'george-hammond',
  'Major General Hank Landry': 'hank-landry',
  "Hak'tyl III": 'haktyl',
  "Hak'tyl ll": 'haktyl',
};

const MONTHS = ['January','February','March','April','May','June','July',
  'August','September','October','November','December'];
export function humanDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return iso || '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function firstSentence(text: string): string {
  const t = (text || '').trim();
  const m = /^.*?[.!?](?=\s|$)/.exec(t);
  return m ? m[0] : t;
}

export function slugifyName(name: string): string {
  return name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const TERMINAL = /[.!?"”’…)]\s*$/;
export function isTruncatedPlot(plot: string): boolean {
  const t = (plot || '').trim();
  return t.length > 0 && !TERMINAL.test(t);
}

/** Plot paragraphs. If the source plot is truncated mid-sentence, the final
 *  incomplete sentence is dropped so the page ends at the last complete
 *  sentence. Nothing is invented. */
export function cleanPlot(plot: string): { paragraphs: string[]; truncated: boolean } {
  const truncated = isTruncatedPlot(plot);
  let paras = (plot || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (truncated && paras.length > 0) {
    let last = paras[paras.length - 1];
    const cut = Math.max(
      last.lastIndexOf('. '), last.lastIndexOf('! '), last.lastIndexOf('? '),
      last.lastIndexOf('."'), last.lastIndexOf('?"'), last.lastIndexOf('!"')
    );
    if (cut > 0) {
      last = last.slice(0, cut + 1);
      paras[paras.length - 1] = last;
    } else {
      paras = paras.slice(0, -1);
    }
  }
  return { paragraphs: paras, truncated };
}

const JUNK_CAST = /^(goa'uld|soldier|medic|monk|guard|serpent guard|female serpent guard|harem guard|dark skinned woman|primitive|slave|airman|jaffa guard|human|man|woman|boy|girl|villager|technician)(\s+#?\d+)?$/i;
export function curatedGuestCast(ep: ExportEpisode): { character: string; actor: string }[] {
  return (ep.guestCast || []).filter((g) => {
    const c = (g.character || '').trim();
    if (!c) return false;
    if (c.includes('#')) return false;
    if (JUNK_CAST.test(c)) return false;
    return true;
  });
}

export interface FlatQuote { speaker: string; line: string }
export function flatQuotes(ep: ExportEpisode): FlatQuote[] {
  const out: FlatQuote[] = [];
  const groups = Array.isArray(ep.quotes) ? ep.quotes : [];
  for (const group of groups) {
    for (const q of Array.isArray(group) ? group : [group]) {
      if (!q || !q.line) continue;
      const line = String(q.line).trim();
      if (!line) continue;
      // Skip pure stage directions with no speaker.
      if (!q.speaker && line.startsWith('(')) continue;
      out.push({ speaker: String(q.speaker || ''), line });
    }
  }
  return out;
}

export function triviaItems(ep: ExportEpisode): string[] {
  return (ep.trivia || '').split('\n').map((t) => t.trim()).filter(Boolean);
}
