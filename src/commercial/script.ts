export type SceneId =
  | "intro"
  | "numbers"
  | "schedule"
  | "tracks"
  | "buildings"
  | "rooms"
  | "nature_animals"
  | "digital"
  | "ags_sport"
  | "campus_trips"
  | "support"
  | "best_summary"
  | "worst_critiques"
  | "finale";

export type AspectRatioMode = "16:9" | "9:16";

export interface CommercialScene {
  id: SceneId;
  index: number;
  title: string;
  subtitle: string;
  badgeText: string;
  accentColor: string;
  defaultDurationSec: number;
  voiceText: string;
}

export interface VoiceOption {
  id: "Charon" | "Kore" | "Fenrir" | "Zephyr";
  label: string;
  character: string;
  stylePrompt: string;
}

export interface TimelineSegment {
  scene: CommercialScene;
  startSec: number;
  endSec: number;
  durationSec: number;
  voiceStartSec: number;
  voiceEndSec: number;
  hasVoice: boolean;
}

export interface CommercialTimeline {
  segments: TimelineSegment[];
  totalDurationSec: number;
}

export const DEFAULT_SCENES: CommercialScene[] = [
  {
    id: "intro",
    index: 1,
    title: "Standort & Leitung",
    subtitle: "Rektor-Klaus-Straße 50 · 73525 Schwäbisch Gmünd",
    badgeText: "Innenstadt-Campus",
    accentColor: "#38bdf8",
    defaultDurationSec: 20.5,
    voiceText:
      "Mitten auf dem Innenstadt-Campus von Schwäbisch Gmünd, in der Rektor-Klaus-Straße fünfzig, Postleitzahl 73525, liegt die Schiller-Realschule mit Werkrealschule im Verbund. Geleitet wird sie seit September zweitausendzwanzig von Schulleiter Steffen Greiner und Konrektor Jonathan Härtel.",
  },
  {
    id: "numbers",
    index: 2,
    title: "Schüler, Lehrer & Klassen",
    subtitle: "~360 Schüler · 35+ Lehrkräfte · 19 Klassen · 20 Zimmer",
    badgeText: "Zahlen & Fakten",
    accentColor: "#60a5fa",
    defaultDurationSec: 21.0,
    voiceText:
      "Rund dreihundertsechzig Schülerinnen und Schüler besuchen die Schule – verteilt auf Realschule, Werkrealschule und Vorbereitungsklassen für Sprachanfänger. Sie lernen in neunzehn Klassen und zwanzig Klassenzimmern, begleitet von über fünfunddreißig Lehrkräften.",
  },
  {
    id: "schedule",
    index: 3,
    title: "Tagesablauf & Ganztag",
    subtitle: "Start 07:40 Uhr · 6 Stunden bis 12:50 · Offener Ganztag",
    badgeText: "Stundenplan",
    accentColor: "#2dd4bf",
    defaultDurationSec: 21.5,
    voiceText:
      "Der Unterricht startet um sieben Uhr vierzig. Nach der dritten Stunde folgt von zehn Uhr fünf bis zehn Uhr fünfundzwanzig die große Pause, bis zwölf Uhr fünfzig laufen sechs Vormittagsstunden. Für Klassen fünf und sechs gibt es bis vierzehn Uhr eine betreute Mittagspause samt offenem Ganztag von Montag bis Donnerstag.",
  },
  {
    id: "tracks",
    index: 4,
    title: "Drei Abschlüsse & Profile",
    subtitle: "Hauptschule, Werkrealschule, Realschule · Technik, AES, Französisch",
    badgeText: "Bildungswege",
    accentColor: "#818cf8",
    defaultDurationSec: 21.5,
    voiceText:
      "Im Verbund sind alle drei Abschlüsse unter einem Dach möglich: Hauptschulabschluss, Werkrealschulabschluss und Realschulabschluss mit Übergang in Ausbildung oder berufliche Gymnasien. Als Wahlpflichtfach wählen Jugendliche Technik, Französisch oder Alltagskultur, Ernährung und Soziales, kurz AES.",
  },
  {
    id: "buildings",
    index: 5,
    title: "Altbau, Neubau & Sanierung",
    subtitle: "3 Etagen Altbau · Holztafel-Aufstockung · Ostbau & Aufzug",
    badgeText: "Architektur",
    accentColor: "#38bdf8",
    defaultDurationSec: 22.0,
    voiceText:
      "Der Campus vereint den dreistöckigen Altbau mit Sekretariat und Lehrerzimmer, den aufgestockten Neubau in Holztafelbauweise für die Ganztagsbetreuung sowie ein separates Ostgebäude. Seit zweitausendsechzehn wurde generalsaniert – mit energetischer Fassade, neuer Elektrik, Aufzug für Barrierefreiheit und zweiter Fluchttreppe.",
  },
  {
    id: "rooms",
    index: 6,
    title: "Alle Fachräume im Detail",
    subtitle: "Biologie, Physik, Chemie, 2 Technikräume, Kunst, Küche & Bistro",
    badgeText: "Raumprogramm",
    accentColor: "#60a5fa",
    defaultDurationSec: 21.5,
    voiceText:
      "Zusätzlich zu zwanzig Klassenzimmern gibt es über acht Fachräume: zuerst sanierte Naturwissenschaften mit Biologie-, Physik- und Chemiesaal. Dazu zählen ein großer Saal für Bildende Kunst, eine Schulküche für AES, zwei Technikräume im Untergeschoss und ein Computerraum samt Laptop- und Tablet-Koffern.",
  },
  {
    id: "nature_animals",
    index: 7,
    title: "Tierhaltung, Biotop & Garten",
    subtitle: "Kleintiere im Bio-Raum · Tierhaltungs-AG (Strobel) · Biotop 2021",
    badgeText: "Natur & Tiere",
    accentColor: "#34d399",
    defaultDurationSec: 23.0,
    voiceText:
      "Besonders prägend ist die Kleintierhaltung direkt im Biologie-Vorbereitungsraum, aufgebaut zweitausendeinundzwanzig. Die dort lebenden Kleintiere sind fest in den Biologieunterricht eingebunden – eine starre Online-Artenliste gibt es nicht, da Pflege und Besatz mittwochs Lehrer Herr Strobel mit der Tierhaltungs-AG steuert. Ergänzt wird sie von Frau Hubers Schulgarten-AG und dem erneuerten Biotop am Osthof.",
  },
  {
    id: "digital",
    index: 8,
    title: "Digitalisierung & 3D-Druck",
    subtitle: "ComThink-Pilotschule BW · Tablets, Medientechnik & 3D-Druck-AG",
    badgeText: "Zukunft & Tech",
    accentColor: "#38bdf8",
    defaultDurationSec: 20.5,
    voiceText:
      "Digital ist die Schule als ComThink-Pilotschule im Programm Digitale Schule Baden-Württemberg aktiv. Laptops, Tablets und neue Medientechnik fördern strukturiertes Problemlösen, ergänzt durch die dreidimensionale Druck-AG am Mittwoch mit Herrn Zymaras.",
  },
  {
    id: "ags_sport",
    index: 9,
    title: "Schach, Klettern, MTB & Musik",
    subtitle: "Deutsche Schachschule (Bajaly) · MTB & Kletterschmiede (Schneider)",
    badgeText: "AG-Vielfalt",
    accentColor: "#a78bfa",
    defaultDurationSec: 23.0,
    voiceText:
      "Stark ist das AG-Programm: Die Schach-AG mit Herrn Bajaly mittwochs von vierzehn bis fünfzehn Uhr dreißig brachte das Siegel Deutsche Schachschule. Bei Sina und Markus Schneider fährt die Mountainbike-AG durch Hölltal, Straßdorf und Schießtal inklusive Reifen-Reparatur, bei Regen klettert sie in der Kletterschmiede Nepperberg. Hinzu kommen Chor-, Fußball- und Tanz-AG.",
  },
  {
    id: "campus_trips",
    index: 10,
    title: "Schiller-Bistro, Partner & Reisen",
    subtitle: "Donnerstags-Bistro · Umicore · Eastbourne & Antibes",
    badgeText: "Schulleben",
    accentColor: "#fbbf24",
    defaultDurationSec: 22.5,
    voiceText:
      "Im zweitausendsieben gegründeten Schiller-Bistro kochen donnerstags von zwölf Uhr fünfzig bis vierzehn Uhr rund fünfzehn Eltern mit Schülern und Lehrkräften Schiller-Burger, Pasta und Fruchtspieße. Die SMV organisiert Motto-Tage mit Fotobox. Bildungspartner Umicore unterstützt die Berufsorientierung, und Klassen neun und zehn reisen nach Eastbourne in Südengland oder ins französische Antibes.",
  },
  {
    id: "support",
    index: 11,
    title: "Förderung & Schulsozialarbeit",
    subtitle: "Mathe macht stark · SILKY4FUTURE · Sozialarbeit & VKL",
    badgeText: "Unterstützung",
    accentColor: "#2dd4bf",
    defaultDurationSec: 21.0,
    voiceText:
      "Freiwillige, vertrauliche Schulsozialarbeit bietet eigene Ansprechpartnerinnen für Realschule und Werkrealschule inklusive Konfliktberatung und Waldpädagogik. Hinzu kommen Mathe macht stark, das Inklusionslabor SILKY4FUTURE, Lions Quest, Workshops mit helden e.V. sowie Sprachförderung in VKL-Klassen.",
  },
  {
    id: "best_summary",
    index: 12,
    title: "Die besten Sachen im Überblick",
    subtitle: "Sanierung, Aufzug, Digitalprofil, AGs & familiäre Größe",
    badgeText: "Top-Stärken",
    accentColor: "#34d399",
    defaultDurationSec: 20.5,
    voiceText:
      "Die besten Seiten im Überblick: familiäre Nähe mit dreihundertsechzig Lernenden, die Generalsanierung mit Aufzug und neuen Fachräumen, ComThink-Digitalprofil, Deutsche Schachschule, Outdoor-AGs, eigenes Biotop samt Kleintierhaltung und alle drei Abschlüsse unter einem Dach.",
  },
  {
    id: "worst_critiques",
    index: 13,
    title: "Die schlechtesten Sachen & Kritik",
    subtitle: "Altbau-Grenzen, geteilter Pausenhof, Baujahre & Netz-Stimmen",
    badgeText: "Schwächen",
    accentColor: "#fb7185",
    defaultDurationSec: 23.0,
    voiceText:
      "Die Schwächen und Kritikpunkte: Trotz Sanierung bleibt ein dreistöckiger Altbau-Kern mit begrenzten Raumreserven, und das Ostgebäude liegt separat. Der Innenstadt-Campus hat einen geteilten Pausenhof in West und Ost ohne große Wiesen. Dazu kamen mehrjährige Ferien-Baustellen, vereinzelt anonyme Online-Kritik zu Leistungsdruck auf schulen.de sowie die politische Debatte zur Werkrealschule.",
  },
  {
    id: "finale",
    index: 14,
    title: "Gesamtfazit & Kennzahlen",
    subtitle: "schiller-realschule-gmuend.de · Tel. 07171 6034900 · PLZ 73525",
    badgeText: "Fazit",
    accentColor: "#38bdf8",
    defaultDurationSec: 18.5,
    voiceText:
      "Unterm Strich ist die Schiller-Realschule Schwäbisch Gmünd keine Großschule auf der grünen Wiese, sondern ein vielseitiger Innenstadt-Verbund mit kompakten Bau-Grenzen und überraschend starkem Praxisprofil. Mehr Infos gibt es auf schiller-realschule-gmuend.de.",
  },
];

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "Charon",
    label: "Charon · Souverän & Tief",
    character: "Ruhige, sachlich-starke Dokumentarstimme für Fakten & Architektur",
    stylePrompt:
      "Souveräne, ruhige, tiefe deutsche Dokumentar- und Erzählstimme. Klar artikuliert, neutral-informativ, warme Resonanz, natürliche Pausen zwischen Fakten.",
  },
  {
    id: "Kore",
    label: "Kore · Klar & Modern",
    character: "Präzise, angenehme Studio-Sprecherin für Schulporträts",
    stylePrompt:
      "Klare, moderne, gut verständliche deutsche Studio-Sprecherin für Erklär- und Dokumentarfilme. Präzise Betonung, ausgewogenes Tempo.",
  },
  {
    id: "Fenrir",
    label: "Fenrir · Dynamisch & Direkt",
    character: "Energiegeladene Sprecherstimme mit starkem Erzähltempo",
    stylePrompt:
      "Dynamische, direkte, markante deutsche Sprecherstimme. Prägnante Betonung auf Zahlen und Kontrasten, moderner Rhythmus.",
  },
  {
    id: "Zephyr",
    label: "Zephyr · Warm & Nahbar",
    character: "Freundliche, ausgewogene Erzählerstimme für Bildungsthemen",
    stylePrompt:
      "Warme, nahbare, ruhige deutsche Erzählerstimme. Klar strukturiert, empathisch und souverän.",
  },
];

export const TARGET_COMMERCIAL_DURATION_SEC = 300.0;

export function buildTimeline(
  scenes: CommercialScene[],
  voiceBuffers: Partial<Record<SceneId, AudioBuffer>>
): CommercialTimeline {
  const rawSegments = scenes.map((scene, i) => {
    const buf = voiceBuffers[scene.id];
    const leadIn = i === 0 ? 0.55 : 0.45;
    const tailOut = i === scenes.length - 1 ? 1.8 : 0.85;
    const baseDur = buf
      ? Math.max(scene.defaultDurationSec * 0.72, leadIn + buf.duration + tailOut)
      : scene.defaultDurationSec;
    return {
      scene,
      buf,
      leadIn,
      baseDur,
    };
  });

  const rawTotal = rawSegments.reduce((sum, s) => sum + s.baseDur, 0);
  const extraNeeded = Math.max(0, TARGET_COMMERCIAL_DURATION_SEC - rawTotal);
  const perSceneExtra = rawSegments.length > 0 ? extraNeeded / rawSegments.length : 0;

  const segments: TimelineSegment[] = [];
  let cursor = 0;

  for (let i = 0; i < rawSegments.length; i++) {
    const item = rawSegments[i];
    const extra = i === rawSegments.length - 1 ? perSceneExtra * 1.15 : perSceneExtra * 0.98;
    const durationSec = Math.round((item.baseDur + extra) * 100) / 100;
    const voiceStartSec = cursor + item.leadIn;
    const voiceEndSec = item.buf ? voiceStartSec + item.buf.duration : voiceStartSec;

    segments.push({
      scene: item.scene,
      startSec: cursor,
      endSec: cursor + durationSec,
      durationSec,
      voiceStartSec,
      voiceEndSec,
      hasVoice: Boolean(item.buf),
    });

    cursor += durationSec;
  }

  return {
    segments,
    totalDurationSec: Math.round(cursor * 100) / 100,
  };
}
