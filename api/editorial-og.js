import { readFileSync } from 'node:fs';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { NO_STORE_HEADERS, methodNotAllowed } from './_lib/http.js';
import '../lib/report-parser.js';

const { VibeReportParser } = globalThis;

const SERIF_REGULAR = readFileSync(new URL('../fonts/InstrumentSerif-Regular.ttf', import.meta.url));
const SERIF_ITALIC = readFileSync(new URL('../fonts/InstrumentSerif-Italic.ttf', import.meta.url));
const SANS_FONT = readFileSync(new URL('../fonts/og-inter.woff', import.meta.url));
const FALLBACK_OG = readFileSync(new URL('../og-card.png', import.meta.url));

function firstParam(val) {
  return String(Array.isArray(val) ? val[0] : val || '').trim();
}

function clean(val, max = 140) {
  const s = String(val || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function buildEditorialCardTree(query = {}) {
  const handle = clean(firstParam(query.n) || '2026 Builder', 32);
  const issue = clean(firstParam(query.issue) || '001', 8);
  const headline = clean(firstParam(query.h) || 'A Month of Building With Claude Code', 88);
  const quote = clean(firstParam(query.q) || '', 280);
  const stats = clean(firstParam(query.s) || 'Parsed locally from Claude Code /insights', 88);
  const chaptersRaw = clean(firstParam(query.c) || '', 140);
  const chapters = chaptersRaw ? chaptersRaw.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 3) : [];
  const rawInk = firstParam(query.ink).toLowerCase();
  const ink = VibeReportParser.INK_ACCENTS[rawInk] || VibeReportParser.INK_ACCENTS.vermilion;

  const headlineSize = headline.length > 52 ? 56 : headline.length > 34 ? 66 : 76;

  return {
    type: 'div',
    props: {
      style: {
        width: '1200px',
        height: '630px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#F6F3EC',
        color: '#141413',
        padding: '44px 56px 40px',
        fontFamily: 'Inter',
        position: 'relative',
      },
      children: [
        // Top vermilion/risograph editorial rule
        {
          type: 'div',
          props: {
            style: {
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: '8px',
              backgroundColor: ink.hex,
            },
          },
        },
        // Masthead
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid #DED7C8',
              paddingBottom: '16px',
              fontSize: '15px',
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#5C5850',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: { display: 'flex', alignItems: 'center', gap: '12px' },
                  children: [
                    { type: 'span', props: { style: { color: ink.hex, fontWeight: 700 }, children: `ISSUE № ${issue}` } },
                    { type: 'span', props: { style: { color: '#B5AEA0' }, children: '·' } },
                    { type: 'span', props: { children: 'VIBESTATS 2026 EDITION' } },
                  ],
                },
              },
              {
                type: 'div',
                props: {
                  style: { fontWeight: 700, color: '#141413', letterSpacing: '0.02em', textTransform: 'none', fontSize: '18px' },
                  children: handle,
                },
              },
            ],
          },
        },
        // Centerpiece: Instrument Serif 1-of-1 Headline + Moment of the Year pull quote
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              marginTop: '14px',
              marginBottom: '14px',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    fontFamily: 'Instrument Serif',
                    fontSize: `${headlineSize}px`,
                    lineHeight: 1.03,
                    color: '#141413',
                    letterSpacing: '-0.01em',
                  },
                  children: headline,
                },
              },
              quote
                ? {
                    type: 'div',
                    props: {
                      style: {
                        display: 'flex',
                        borderLeft: `4px solid ${ink.hex}`,
                        paddingLeft: '20px',
                        paddingTop: '4px',
                        paddingBottom: '4px',
                        fontFamily: 'Instrument Serif',
                        fontStyle: 'italic',
                        fontSize: '28px',
                        lineHeight: 1.28,
                        color: '#3A3732',
                      },
                      children: `“${quote}”`,
                    },
                  }
                : null,
              chapters.length
                ? {
                    type: 'div',
                    props: {
                      style: { display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' },
                      children: chapters.map((ch) => ({
                        type: 'div',
                        props: {
                          style: {
                            backgroundColor: '#EAE4D7',
                            color: '#2B2926',
                            padding: '6px 14px',
                            borderRadius: '999px',
                            fontSize: '15px',
                            fontWeight: 600,
                          },
                          children: ch,
                        },
                      })),
                    },
                  }
                : null,
            ].filter(Boolean),
          },
        },
        // Footer
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTop: '1px solid #DED7C8',
              paddingTop: '16px',
              fontSize: '15px',
              color: '#6B655B',
            },
            children: [
              { type: 'span', props: { children: stats } },
              {
                type: 'span',
                props: { style: { color: ink.hex, fontWeight: 700 }, children: 'vibestats.io — drop your /insights report' },
              },
            ],
          },
        },
      ],
    },
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET'], NO_STORE_HEADERS);

  try {
    const tree = buildEditorialCardTree(req.query || {});
    const svg = await satori(tree, {
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Instrument Serif', data: SERIF_REGULAR, weight: 400, style: 'normal' },
        { name: 'Instrument Serif', data: SERIF_ITALIC, weight: 400, style: 'italic' },
        { name: 'Inter', data: SANS_FONT, weight: 400, style: 'normal' },
        { name: 'Inter', data: SANS_FONT, weight: 700, style: 'normal' },
      ],
    });
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).send(png);
  } catch (err) {
    console.error('GET /api/editorial-og error:', err);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(FALLBACK_OG);
  }
}
