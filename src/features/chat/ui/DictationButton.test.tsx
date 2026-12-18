import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Composer } from './Composer'
import type { DictationEnv, Recognition, RecognitionErrorEvent, RecognitionEvent, RecorderLike } from '../model/dictation'

class FakeRecognition implements Recognition {
  static instances: FakeRecognition[] = []
  lang = ''
  continuous = false
  interimResults = false
  onresult: ((event: RecognitionEvent) => void) | null = null
  onerror: ((event: RecognitionErrorEvent) => void) | null = null
  onend: (() => void) | null = null
  started = false
  stopped = false
  constructor() {
    FakeRecognition.instances.push(this)
  }
  start() {
    this.started = true
  }
  stop() {
    this.stopped = true
    this.onend?.()
  }
  abort() {}
  /** Emits results as the browser does: every result so far, the last one maybe interim. */
  emit(results: Array<[string, boolean]>) {
    const list = results.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }))
    this.onresult?.({ resultIndex: 0, results: list })
  }
}

class FakeRecorder implements RecorderLike {
  static last: FakeRecorder | null = null
  mimeType = 'audio/webm'
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor() {
    FakeRecorder.last = this
  }
  start() {}
  stop() {
    this.ondataavailable?.({ data: new Blob(['voice'], { type: 'audio/webm' }) })
    this.onstop?.()
  }
}

const stopTrack = vi.fn()
const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown

const chromeUa = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'

function env(partial: Partial<DictationEnv>): DictationEnv {
  return { Recognition: null, Recorder: null, getUserMedia: null, userAgent: chromeUa, ...partial }
}

function Harness({ dictationEnv, initial = '', onSend = () => {}, transcribe }: {
  dictationEnv: DictationEnv
  initial?: string
  onSend?: (text: string) => void
  transcribe?: (audio: { base64: string; mimeType: string }) => Promise<string>
}) {
  const [value, setValue] = useState(initial)
  return (
    <Composer
      value={value}
      onChange={setValue}
      onSend={onSend}
      onStop={() => {}}
      streaming={false}
      transcribe={transcribe}
      dictationEnv={dictationEnv}
    />
  )
}

beforeEach(() => {
  FakeRecognition.instances = []
  FakeRecorder.last = null
  stopTrack.mockClear()
})

describe('DictationButton', () => {
  it('is hidden on Firefox without the Speech API, and when nothing can record', () => {
    const { unmount } = render(
      <Harness
        dictationEnv={env({
          userAgent: 'Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/133.0',
          Recorder: FakeRecorder,
          getUserMedia: async () => fakeStream as MediaStream,
        })}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Dictar' })).toBeNull()
    unmount()
    render(<Harness dictationEnv={env({})} />)
    expect(screen.queryByRole('button', { name: 'Dictar' })).toBeNull()
  })

  it('writes the live transcript after the existing text, keeps it editable and never sends it by itself', () => {
    const onSend = vi.fn()
    render(<Harness dictationEnv={env({ Recognition: FakeRecognition })} initial="Mañana" onSend={onSend} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dictar' }))
    const recognition = FakeRecognition.instances[0]
    expect(recognition).toMatchObject({ started: true, lang: 'es-ES', continuous: true, interimResults: true })
    expect(screen.getByRole('button', { name: 'Terminar dictado' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Escuchando')

    const textarea = screen.getByRole('textbox', { name: 'Mensaje para el asistente' })
    act(() => recognition?.emit([['quiero rodar', false]]))
    expect(textarea).toHaveValue('Mañana quiero rodar')
    act(() => recognition?.emit([['quiero rodar ', true], ['una hora', false]]))
    expect(textarea).toHaveValue('Mañana quiero rodar una hora')

    fireEvent.click(screen.getByRole('button', { name: 'Terminar dictado' }))
    expect(recognition?.stopped).toBe(true)
    expect(screen.getByRole('button', { name: 'Dictar' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.change(textarea, { target: { value: 'Mañana quiero rodar una hora suave' } })
    expect(textarea).toHaveValue('Mañana quiero rodar una hora suave')
    expect(onSend).not.toHaveBeenCalled()
  })

  it('falls back to MediaRecorder and inserts the server transcript when the Speech API is missing', async () => {
    const transcribe = vi.fn(async () => 'cómo voy esta semana')
    render(
      <Harness
        dictationEnv={env({ Recorder: FakeRecorder, getUserMedia: async () => fakeStream as MediaStream })}
        transcribe={transcribe}
      />,
    )
    const mic = screen.getByRole('button', { name: 'Dictar' })
    expect(mic).toHaveAttribute('data-dictation-mode', 'recorder')
    fireEvent.click(mic)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Terminar dictado' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Terminar dictado' }))
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('cómo voy esta semana'))
    expect(transcribe).toHaveBeenCalledWith({ base64: btoa('voice'), mimeType: 'audio/webm' })
    expect(stopTrack).toHaveBeenCalled()
  })

  it('switches to the recorder when speech recognition is not allowed (installed iOS PWA)', () => {
    render(
      <Harness
        dictationEnv={env({ Recognition: FakeRecognition, Recorder: FakeRecorder, getUserMedia: async () => fakeStream as MediaStream })}
        transcribe={async () => ''}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictar' }))
    act(() => FakeRecognition.instances[0]?.onerror?.({ error: 'service-not-allowed' }))
    expect(screen.getByRole('button', { name: 'Dictar' })).toHaveAttribute('data-dictation-mode', 'recorder')
  })
})
