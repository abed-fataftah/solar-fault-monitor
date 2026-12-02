// Structured JSON logs, one object per line, read in Render's log view.

type Level = 'debug' | 'info' | 'warn' | 'error'
type Fields = Readonly<Record<string, unknown>>

export type Log = Readonly<Record<Level, (msg: string, fields?: Fields) => void>>

const write =
  (level: Level) =>
  (msg: string, fields: Fields = {}): void => {
    const line = JSON.stringify({ level, time: new Date().toISOString(), msg, ...fields })
    if (level === 'error' || level === 'warn') console.error(line)
    else console.log(line)
  }

export const log: Log = {
  debug: write('debug'),
  info: write('info'),
  warn: write('warn'),
  error: write('error'),
}
