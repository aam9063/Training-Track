// Dictation fallback: the browser uploads a short recording as base64 when the Web Speech API is
// missing or blocked (e.g. inside an installed iOS PWA). The clip lives only in memory for the
// transcription request; it is never written to storage or the database.

export class InvalidAudioError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidAudioError'
  }
}

const EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/aac': 'aac',
}

/** Decodes base64 (optionally a `data:` URL) into an audio Blob with a filename Whisper accepts. */
export function decodeAudio(base64: string, mimeType?: string): { audio: Blob; filename: string } {
  let payload = base64.trim()
  let type = mimeType?.split(';')[0]?.trim().toLowerCase() || ''
  const dataUrl = payload.match(/^data:([^;,]+)[^,]*;base64,(.*)$/s)
  if (dataUrl) {
    type = type || (dataUrl[1] ?? '').toLowerCase()
    payload = dataUrl[2] ?? ''
  }
  payload = payload.replace(/\s+/g, '')
  if (payload === '' || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) throw new InvalidAudioError('audio is not valid base64')
  let binary: string
  try {
    binary = atob(payload)
  } catch {
    throw new InvalidAudioError('audio is not valid base64')
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const finalType = type || 'audio/webm'
  return { audio: new Blob([bytes], { type: finalType }), filename: `dictation.${EXTENSIONS[finalType] ?? 'webm'}` }
}
