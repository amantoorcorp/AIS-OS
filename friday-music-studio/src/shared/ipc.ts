// Every IPC channel and the Zod schema its payload must satisfy. The main
// process validates each payload against these before doing anything.
// The renderer never sends file paths, URLs or commands: files are chosen
// through native dialogs in the main process and referenced by ID.

import { z } from 'zod';

const id = z.uuid();
const shortText = (max: number) => z.string().max(max);

export const BrandingSchema = z.strictObject({
  watermarkText: shortText(80),
  watermarkPosition: z.enum(['top_left', 'bottom_right']),
  textCase: z.enum(['as_written', 'upper']),
  textScale: z.number().min(0.4).max(2),
  backgroundMotion: z.enum(['none', 'drift']),
  backgroundFit: z.enum(['fill', 'whole']),
  backgroundUpscale: z.boolean(),
  logoAssetId: id.nullable(),
  logoSize: z.number().min(3).max(30),
  backgroundDim: z.number().min(0).max(0.8),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  lyricPosition: z.enum(['center', 'lower']),
  lyricAlign: z.enum(['center', 'left']).optional(),
  lyricLines: z.union([z.literal(1), z.literal(2)]).optional(),
  lyricOffsetX: z.number().min(-45).max(45),
  lyricOffsetY: z.number().min(-45).max(45),
  lyricColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  lyricBold: z.boolean(),
  letterSpacing: z.number().min(0).max(20),
  lyricOutline: z.number().min(0).max(12),
  fontFamily: z.string().min(1).max(64).regex(/^[A-Za-z0-9 _-]+$/),
});

export const CueSchema = z.strictObject({
  id,
  startMs: z.number().int().min(0).max(24 * 3600 * 1000),
  endMs: z.number().int().min(0).max(24 * 3600 * 1000),
  text: shortText(400),
});

export const ProjectPatchSchema = z
  .strictObject({
    title: z.string().min(1).max(200),
    artist: shortText(200),
    lyrics: shortText(20_000),
    stylePrompt: shortText(2_000),
    rightsNotes: shortText(10_000),
    chosenAudioAssetId: id.nullable(),
    backgroundAssetId: id.nullable(),
    branding: BrandingSchema,
  })
  .partial();

export const channels = {
  'dashboard:get': z.undefined(),
  'projects:list': z.undefined(),
  'projects:get': z.strictObject({ projectId: id }),
  'projects:create': z.strictObject({ title: z.string().min(1).max(200), artist: shortText(200) }),
  'projects:update': z.strictObject({ projectId: id, patch: ProjectPatchSchema }),
  'projects:archive': z.strictObject({ projectId: id }),
  'assets:import': z.strictObject({ projectId: id, kind: z.enum(['audio', 'image', 'video']) }),
  'assets:importPicture': z.strictObject({ projectId: id, name: z.string().min(1).max(300), data: z.instanceof(Uint8Array) }),
  'assets:importLogo': z.strictObject({ projectId: id }),
  'assets:importPreset': z.strictObject({ projectId: id, presetId: z.enum(['sunset', 'dusk', 'golden', 'night', 'coral', 'mountains', 'city', 'ocean', 'palms', 'neon', 'aurora', 'desert']) }),
  'cues:autoTime': z.strictObject({ projectId: id, estimateMissing: z.boolean() }),
  'cues:save': z.strictObject({ projectId: id, cues: z.array(CueSchema).max(2000) }),
  'render:start': z.strictObject({
    projectId: id,
    quality: z.enum(['1080p', '4k']),
    short: z
      .strictObject({
        startMs: z.number().int().min(0).max(24 * 3600 * 1000),
        lengthMs: z.number().int().min(5_000).max(180_000),
        focusX: z.number().min(0).max(1),
        focusY: z.number().min(0).max(1),
        zoom: z.number().min(1).max(3),
        fit: z.enum(['fill', 'whole']),
        dim: z.number().min(0).max(0.8).optional(),
        backgroundAssetId: id.nullable().optional(),
      })
      .optional(),
  }),
  'render:cancel': z.strictObject({ jobId: id }),
  'render:saveCopy': z.strictObject({ outputId: id }),
  'render:reveal': z.strictObject({ outputId: id }),
  'jobs:list': z.strictObject({ projectId: id.optional() }),
  'providers:list': z.undefined(),
  'generation:prepare': z.strictObject({ projectId: id, providerId: z.string().min(1).max(40) }),
  'generation:approveAndSubmit': z.strictObject({ projectId: id, token: z.string().min(16).max(128) }),
  'generation:refresh': z.strictObject({ jobId: id }),
  'review:approveFinal': z.strictObject({
    projectId: id,
    outputId: id,
    checks: z.strictObject({
      watchedFullVideo: z.literal(true),
      lyricsMatchVocals: z.literal(true),
      rightsReviewed: z.literal(true),
    }),
  }),
  'settings:get': z.undefined(),
  'settings:update': z.strictObject({
    defaultTimezone: z.string().min(1).max(64).optional(),
    defaultArtist: shortText(200).optional(),
    generationLimitPer24h: z.number().int().min(0).max(50).optional(),
    defaultBranding: BrandingSchema.optional(),
  }),
  'settings:pickBinary': z.strictObject({ which: z.enum(['ffmpeg', 'ffprobe']) }),
  'settings:resetBinary': z.strictObject({ which: z.enum(['ffmpeg', 'ffprobe']) }),
  'settings:checkTools': z.undefined(),
  'app:tools': z.undefined(),
  'app:openData': z.undefined(),
  'mix:analyze': z.strictObject({ projectIds: z.array(id).min(1).max(100) }),
  'mix:pickPicture': z.undefined(),
  'mix:create': z.strictObject({
    title: shortText(200),
    projectIds: z.array(id).min(2).max(100),
    crossfadeMs: z.number().int().min(0).max(15_000),
    auto: z.boolean(),
    matchTempo: z.boolean(),
    picture: z.discriminatedUnion('type', [
      z.strictObject({ type: z.literal('first') }),
      z.strictObject({ type: z.literal('each') }),
      z.strictObject({ type: z.literal('preset'), id: z.enum(['sunset', 'dusk', 'golden', 'night', 'coral', 'mountains', 'city', 'ocean', 'palms', 'neon', 'aurora', 'desert']) }),
      z.strictObject({ type: z.literal('upload'), token: z.uuid() }),
    ]),
  }),
  'mix:get': z.strictObject({ projectId: id }),
  'audio:peaks': z.strictObject({ projectId: id }),
  'library:get': z.undefined(),
  'library:open': z.undefined(),
  'library:pick': z.undefined(),
  'diagnostics:export': z.undefined(),
} as const;

export type Channel = keyof typeof channels;
export type ChannelInput<C extends Channel> = z.infer<(typeof channels)[C]>;

export const EVENT_RENDER_PROGRESS = 'event:render-progress';
export const EVENT_JOBS_CHANGED = 'event:jobs-changed';

/** Shape of an IPC reply. Errors are redacted strings, never raw objects. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string };
