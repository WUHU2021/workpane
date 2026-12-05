import { spawn } from 'node:child_process'
import { Problem } from './store.js'

export const maxDictationBytes = 4 * 1024 * 1024
export const maxDictationSeconds = 60
export const dictationTypes = ['audio/mp4', 'audio/webm', 'audio/ogg', 'audio/wav']

export function createTranscriber(command) {
  if (!command) {
    return null
  }
  let active = false
  const [executable, ...args] = command

  return async (audio, mimeType, clientSignal) => {
    if (!audio.length) {
      throw new Problem(400, '没有录到音频。')
    }
    if (clientSignal.aborted) {
      throw new Problem(499, '已取消转写。')
    }
    if (active) {
      throw new Problem(429, '转写服务正在处理另一段录音，请稍后重试。')
    }
    active = true
    const timeLimit = AbortSignal.timeout(45_000)
    const signal = AbortSignal.any([clientSignal, timeLimit])
    try {
      const output = await new Promise((resolve, reject) => {
        const child = spawn(executable, args, {
          stdio: ['pipe', 'pipe', 'ignore'],
          signal,
          killSignal: 'SIGKILL',
          env: {
            ...process.env,
            WORKPANE_DICTATION_MIME: mimeType,
            WORKPANE_DICTATION_MAX_SECONDS: String(maxDictationSeconds),
          },
        })
        const chunks = []
        let bytes = 0
        child.on('error', reject)
        child.stdout.on('data', (chunk) => {
          bytes += chunk.length
          if (bytes > 64_000) {
            child.kill('SIGKILL')
            reject(new Error('Invalid transcription output length'))
            return
          }
          chunks.push(chunk)
        })
        child.on('close', (code) =>
          code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error('Transcriber failed')),
        )
        child.stdin.on('error', (error) => {
          if (error.code !== 'EPIPE') {
            reject(error)
          }
        })
        child.stdin.end(audio)
      })
      const answer = JSON.parse(output.toString('utf8'))
      if (answer.error === 'no_speech') {
        throw new Problem(422, '没有识别到语音，请再录一次。')
      }
      if (answer.error === 'invalid_audio') {
        throw new Problem(422, '这段录音无法读取，请再录一次。')
      }
      if (answer.error === 'timeout') {
        throw new Problem(504, '转写超时，请用一段更短的录音重试。')
      }
      if (typeof answer.text !== 'string' || !answer.text.trim()) {
        throw new Error('Invalid transcription response')
      }
      return answer.text.trim()
    } catch (error) {
      if (error instanceof Problem) {
        throw error
      }
      if (clientSignal.aborted) {
        throw new Problem(499, '已取消转写。')
      }
      if (timeLimit.aborted) {
        throw new Problem(504, '转写超时，请用一段更短的录音重试。')
      }
      throw new Problem(503, '语音转写服务暂不可用。')
    } finally {
      active = false
    }
  }
}
