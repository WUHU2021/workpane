import { request } from 'node:http'
export function renderExperiencePreview(socketPath, payload, Problem) {
  return new Promise((resolve, reject) => {
    const fail = (status, code, message, path = '$', remedy) =>
      Object.assign(new Problem(status, message), {
        operationCode: code,
        operationPath: path,
        operationRemedy: remedy,
      })
    const unavailable = () =>
      fail(
        503,
        'PREVIEW_RENDERER_UNAVAILABLE',
        'The isolated visual preview renderer is unavailable.',
      )
    const req = request(
      {
        socketPath,
        path: '/render',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      },
      (response) => {
        const chunks = []
        let bytes = 0
        response.on('data', (chunk) => {
          bytes += chunk.length
          if (bytes > 500000) {
            req.destroy()
            reject(unavailable())
            return
          }
          chunks.push(chunk)
        })
        response.on('error', () => reject(unavailable()))
        response.on('end', () => {
          try {
            const result = JSON.parse(Buffer.concat(chunks))
            if (response.statusCode === 200) {
              return resolve(result)
            }
            reject(
              fail(
                [400, 429, 503].includes(response.statusCode) ? response.statusCode : 503,
                result.code,
                result.error,
                result.path,
                result.remedy,
              ),
            )
          } catch {
            reject(unavailable())
          }
        })
      },
    )
    const timer = setTimeout(() => req.destroy(), 19000)
    req.on('close', () => clearTimeout(timer))
    req.on('error', () => reject(unavailable()))
    req.end(JSON.stringify(payload))
  })
}
